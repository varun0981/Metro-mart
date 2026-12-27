require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const amqp = require('amqplib');

const PORT = Number(process.env.PORT || 3006);
const RABBITMQ_URL = process.env.RABBITMQ_URL;
const RABBITMQ_EXCHANGE = process.env.RABBITMQ_EXCHANGE || 'metromart.events';

if (!RABBITMQ_URL) {
  throw new Error('RABBITMQ_URL environment variable is required for notification-worker');
}

const QUEUES = ['order.created', 'payment.completed'];
const recentNotifications = [];
const MAX_RECENT = 100;

let amqpConnection = null;
let amqpChannel = null;
let rabbitReady = false;
let reconnectTimer = null;
let shuttingDown = false;

function recordNotification(entry) {
  recentNotifications.unshift(entry);
  if (recentNotifications.length > MAX_RECENT) {
    recentNotifications.pop();
  }
}

function handleOrderEvent(payload) {
  const isStatusUpdate = payload.eventType === 'order.status_updated';
  const subject = isStatusUpdate
    ? `MetroMart Order ${payload.orderNumber} is now ${payload.status}`
    : `Order Confirmed! ${payload.orderNumber} — MetroMart`;
  const body = isStatusUpdate
    ? `Hi ${payload.userName || 'Shopper'}, ${payload.note || `your order status changed to ${payload.status}.`}`
    : `Hi ${payload.userName || 'Shopper'}, thanks for your order of ${payload.itemCount || ''} item(s) totaling $${Number(payload.total || 0).toFixed(2)}. Estimated window: ${payload.deliveryWindow || 'Today'}.`;

  const notification = {
    id: payload.eventId || `ntf-${Date.now()}`,
    channel: isStatusUpdate ? 'push+sms' : 'email',
    queue: 'order.created',
    eventType: payload.eventType || 'order.created',
    recipient: payload.userEmail || 'customer@metromart.com',
    orderNumber: payload.orderNumber,
    subject,
    message: body,
    status: 'SENT_SIMULATED',
    processedAt: new Date().toISOString(),
  };

  recordNotification(notification);
  console.log(JSON.stringify({
    level: 'info',
    service: 'notification-worker',
    action: 'DISPATCHED_NOTIFICATION',
    ...notification,
  }));
}

function handlePaymentEvent(payload) {
  const notification = {
    id: payload.eventId || `ntf-${Date.now()}`,
    channel: 'email',
    queue: 'payment.completed',
    eventType: payload.eventType || 'payment.completed',
    recipient: payload.userEmail || 'customer@metromart.com',
    orderId: payload.orderId,
    receiptNumber: payload.receiptNumber,
    subject: `MetroMart Payment Receipt ${payload.receiptNumber}`,
    message: `Payment of $${Number(payload.amount || 0).toFixed(2)} via ${payload.displayMethod || payload.method} processed (${payload.status}).`,
    status: 'SENT_SIMULATED',
    processedAt: new Date().toISOString(),
  };

  recordNotification(notification);
  console.log(JSON.stringify({
    level: 'info',
    service: 'notification-worker',
    action: 'DISPATCHED_PAYMENT_RECEIPT',
    ...notification,
  }));
}

async function connectAndConsume() {
  if (shuttingDown) return;
  try {
    amqpConnection = await amqp.connect(RABBITMQ_URL);
    amqpConnection.on('error', (err) => {
      rabbitReady = false;
      console.error(JSON.stringify({ level: 'warn', service: 'notification-worker', message: 'RabbitMQ error', error: err.message }));
    });
    amqpConnection.on('close', () => {
      rabbitReady = false;
      if (!shuttingDown) {
        reconnectTimer = setTimeout(connectAndConsume, 5000);
        reconnectTimer.unref();
      }
    });

    amqpChannel = await amqpConnection.createChannel();
    await amqpChannel.prefetch(10);
    await amqpChannel.assertExchange(RABBITMQ_EXCHANGE, 'topic', { durable: true });

    for (const queueName of QUEUES) {
      await amqpChannel.assertQueue(queueName, { durable: true });
      await amqpChannel.bindQueue(queueName, RABBITMQ_EXCHANGE, queueName);

      await amqpChannel.consume(queueName, (msg) => {
        if (!msg) return;
        try {
          const payload = JSON.parse(msg.content.toString('utf8'));
          if (queueName === 'order.created') {
            handleOrderEvent(payload);
          } else if (queueName === 'payment.completed') {
            handlePaymentEvent(payload);
          }
          amqpChannel.ack(msg);
        } catch (err) {
          console.error(JSON.stringify({
            level: 'error',
            service: 'notification-worker',
            message: 'Failed to process message',
            queue: queueName,
            error: err.message,
          }));
          amqpChannel.nack(msg, false, false);
        }
      }, { noAck: false });
    }

    rabbitReady = true;
    console.log(JSON.stringify({
      level: 'info',
      service: 'notification-worker',
      message: `Consuming RabbitMQ queues: ${QUEUES.join(', ')}`,
    }));
  } catch (err) {
    rabbitReady = false;
    console.error(JSON.stringify({
      level: 'warn',
      service: 'notification-worker',
      message: 'Failed to connect to RabbitMQ, retrying in 5s',
      error: err.message,
    }));
    reconnectTimer = setTimeout(connectAndConsume, 5000);
    reconnectTimer.unref();
  }
}

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'notification-worker',
    uptime: Math.round(process.uptime()),
    processedCount: recentNotifications.length,
  });
});

app.get('/health/ready', (_req, res) => {
  return res.status(rabbitReady ? 200 : 503).json({
    status: rabbitReady ? 'ready' : 'not_ready',
    service: 'notification-worker',
    checks: { rabbitmq: rabbitReady ? 'up' : 'down' },
    queues: QUEUES,
  });
});

app.get('/api/notifications', (_req, res) => {
  res.json({ notifications: recentNotifications, count: recentNotifications.length });
});

let server;

async function start() {
  server = app.listen(PORT, '0.0.0.0', () => {
    console.log(JSON.stringify({ level: 'info', service: 'notification-worker', message: `Health server listening on port ${PORT}` }));
  });
  await connectAndConsume();
}

async function shutdown(signal) {
  shuttingDown = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  console.log(JSON.stringify({ level: 'info', service: 'notification-worker', message: `Received ${signal}, shutting down gracefully` }));
  const cleanup = async () => {
    await amqpChannel?.close().catch(() => {});
    await amqpConnection?.close().catch(() => {});
    process.exit(0);
  };
  if (server) {
    server.close(cleanup);
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    await cleanup();
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();

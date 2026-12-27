import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const CartContext = createContext(null);

const EMPTY_CART = {
  items: [],
  itemCount: 0,
  subtotal: 0,
  deliveryFee: 0,
  freeDeliveryThreshold: 35,
  freeDeliveryRemaining: 35,
  taxRate: 0.0825,
  tax: 0,
  total: 0,
};

export function CartProvider({ children }) {
  const [cart, setCart] = useState(EMPTY_CART);
  const [isOpen, setIsOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const fetchCart = useCallback(async () => {
    try {
      const data = await api.getCart();
      setCart(data);
    } catch {
      // Keep current cart state on transient error
    }
  }, []);

  useEffect(() => {
    if (!authLoading) {
      fetchCart();
    }
  }, [user?.id, authLoading, fetchCart]);

  const addItem = useCallback(async (product, quantity = 1) => {
    setBusyId(product.id);
    try {
      const data = await api.addToCart(product.id, quantity);
      setCart(data);
      showToast(`Added ${product.name} to cart`, 'success', 2000);
    } catch (err) {
      showToast(err.message || 'Could not add item to cart', 'error');
    } finally {
      setBusyId(null);
    }
  }, [showToast]);

  const updateQuantity = useCallback(async (productId, quantity) => {
    setBusyId(productId);
    try {
      const data = await api.updateCartItem(productId, quantity);
      setCart(data);
    } catch (err) {
      showToast(err.message || 'Could not update quantity', 'error');
    } finally {
      setBusyId(null);
    }
  }, [showToast]);

  const removeItem = useCallback(async (productId) => {
    setBusyId(productId);
    try {
      const data = await api.removeCartItem(productId);
      setCart(data);
    } catch (err) {
      showToast(err.message || 'Could not remove item', 'error');
    } finally {
      setBusyId(null);
    }
  }, [showToast]);

  const clearCart = useCallback(async () => {
    try {
      const data = await api.clearCart();
      setCart(data);
    } catch (err) {
      showToast(err.message || 'Could not clear cart', 'error');
    }
  }, [showToast]);

  const getItemQuantity = useCallback((productId) => {
    const found = cart.items.find((i) => i.productId === productId);
    return found ? found.quantity : 0;
  }, [cart.items]);

  return (
    <CartContext.Provider
      value={{
        cart,
        isOpen,
        busyId,
        openCart: () => setIsOpen(true),
        closeCart: () => setIsOpen(false),
        refreshCart: fetchCart,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        getItemQuantity,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}

import { useState } from 'react';
import { X, User, MapPin, Trash2, Check, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function ProfileModal({ onClose }) {
  const { user, addresses, updateProfile, addAddress, deleteAddress, setDefaultAddress } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    recipientName: user?.fullName || '',
    street: '',
    aptSuite: '',
    city: '',
    state: 'CA',
    zipCode: '',
  });

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ fullName, phone });
      showToast('Profile updated');
    } catch (err) {
      showToast(err.message || 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      await addAddress(addrForm);
      setAddrForm({ label: 'Home', recipientName: user?.fullName || '', street: '', aptSuite: '', city: '', state: 'CA', zipCode: '' });
      setShowAdd(false);
      showToast('Delivery address added');
    } catch (err) {
      showToast(err.message || 'Failed to add address', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 sm:p-7 shadow-2xl relative animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-5 right-5 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-extrabold text-slate-900 mb-5 flex items-center gap-2">
          <User className="w-5 h-5 text-emerald-600" />
          Profile &amp; Delivery Addresses
        </h2>

        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-6 border-b border-slate-200">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(415) 555-0148"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div className="sm:col-span-2 flex items-center justify-between pt-1">
            <span className="text-xs text-slate-400">Account email: {user?.email}</span>
            <button
              type="submit"
              disabled={saving}
              className="px-5 h-9 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Saved Addresses */}
        <div className="pt-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-600" />
              Saved Addresses ({addresses.length})
            </h3>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {showAdd ? 'Cancel' : 'Add Address'}
            </button>
          </div>

          {showAdd && (
            <form onSubmit={handleAddAddress} className="mb-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                placeholder="Label (Home, Office)"
                value={addrForm.label}
                onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                required
                placeholder="Recipient Name"
                value={addrForm.recipientName}
                onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                required
                placeholder="Street Address"
                value={addrForm.street}
                onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })}
                className="sm:col-span-2 h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                placeholder="Apt / Suite"
                value={addrForm.aptSuite}
                onChange={(e) => setAddrForm({ ...addrForm, aptSuite: e.target.value })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                required
                placeholder="City"
                value={addrForm.city}
                onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                required
                placeholder="State (CA)"
                maxLength={2}
                value={addrForm.state}
                onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value.toUpperCase() })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <input
                required
                placeholder="ZIP Code"
                value={addrForm.zipCode}
                onChange={(e) => setAddrForm({ ...addrForm, zipCode: e.target.value })}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none"
              />
              <button
                type="submit"
                className="sm:col-span-2 h-9 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Save Delivery Address
              </button>
            </form>
          )}

          <div className="space-y-2.5">
            {addresses.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No saved addresses yet.</p>
            ) : (
              addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    addr.isDefault ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'
                  }`}
                >
                  <div className="text-xs">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-bold text-slate-900">{addr.label}</span>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                          <Check className="w-2.5 h-2.5" /> Default
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">
                      {addr.street}{addr.aptSuite ? `, ${addr.aptSuite}` : ''}, {addr.city}, {addr.state} {addr.zipCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!addr.isDefault && (
                      <button
                        onClick={() => setDefaultAddress(addr.id)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Set default
                      </button>
                    )}
                    <button
                      onClick={() => deleteAddress(addr.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Delete address"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

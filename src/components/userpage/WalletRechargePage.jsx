import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import Header from '@common/Header';
import Footer from '@common/Footer';
import { fetchWalletSettings, fetchWalletBalance } from '../../redux/slices/walletSlice';
import { allApi } from '@api/api';
import { API_CONSTANTS } from '@constants/apiurl';
import { loadRazorpayScript, openRazorpayModal } from '@utils/razorpay';

const QUICK_AMOUNTS = [50, 100, 200, 500, 1000];

const WalletRechargePage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { enabled: walletEnabled, balance: walletBalance } = useSelector((state) => state.wallet);

  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const userDetails = JSON.parse(localStorage.getItem('userDetails') || '{}');

  useEffect(() => {
    if (!userDetails?.id) { navigate('/sign-in'); return; }
    dispatch(fetchWalletSettings());
    dispatch(fetchWalletBalance(userDetails.id));
  }, []);

  const handleRecharge = async () => {
    const amt = parseFloat(amount);
    if (!amount || isNaN(amt) || amt < 1) {
      setErrorMsg('Enter a valid amount (minimum ₹1)');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        setErrorMsg('Failed to load payment gateway. Please try again.');
        setLoading(false);
        return;
      }

      const createRes = await allApi.post(API_CONSTANTS.PAYMENT_CREATE_ORDER, {
        user_id: userDetails.id,
        amount: amt,
      });

      const { razorpay_key_id, razorpay_order, name, logo } = createRes.data;

      const paymentResponse = await openRazorpayModal({
        keyId: razorpay_key_id,
        order: razorpay_order,
        name,
        logo,
        prefill: { name: userDetails.name || '', email: userDetails.email || '' },
      });

      await allApi.post(API_CONSTANTS.PAYMENT_VERIFY, {
        razorpay_order_id: paymentResponse.razorpay_order_id,
        razorpay_payment_id: paymentResponse.razorpay_payment_id,
        razorpay_signature: paymentResponse.razorpay_signature,
        type: 'wallet',
        user_id: userDetails.id,
        amount: razorpay_order.amount,
      });

      setSuccessMsg(`₹${amt.toFixed(2)} added to your wallet!`);
      setAmount('');
      dispatch(fetchWalletBalance(userDetails.id));
    } catch (err) {
      if (err.message === 'Payment cancelled by user') {
        setErrorMsg('Payment was cancelled.');
      } else {
        setErrorMsg(err.response?.data?.message || err.message || 'Recharge failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (!walletEnabled) {
    return (
      <div className="min-h-screen bg-white">
        <Header />
        <div className="flex flex-col items-center justify-center min-h-[60vh] mt-16 px-4 text-center">
          <i className="ri-wallet-3-line text-6xl text-gray-300 mb-4"></i>
          <h2 className="text-xl font-bold text-gray-700 mb-2">Wallet Not Available</h2>
          <p className="text-gray-500 text-sm">The wallet feature is not enabled for this store.</p>
        </div>
        <Footer data={[]} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <Header />
      <div className="mt-16 p-4 max-w-md mx-auto">
        <div className="text-sm text-gray-600 mb-4 pt-4">
          <span className="cursor-pointer hover:text-green-700" onClick={() => navigate('/')}>Home</span>
          <span className="mx-2">{'>'}</span>
          <span className="text-gray-800 font-medium">Wallet Recharge</span>
        </div>
        <div className="flex items-center gap-3 mb-6">
          <h1 className="text-xl font-bold text-gray-900">Recharge Wallet</h1>
        </div>

        {/* Current Balance */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-500 rounded-2xl p-5 mb-6 text-white">
          <p className="text-sm opacity-80 mb-1">Current Wallet Balance</p>
          <p className="text-3xl font-bold">₹{(walletBalance || 0).toFixed(2)}</p>
        </div>

        <div className="bg-gray-50 rounded-xl p-5 text-center">
          <i className="ri-wallet-3-line text-4xl text-gray-300 mb-3 block"></i>
          <p className="text-sm font-semibold text-gray-600">Online recharge is currently unavailable.</p>
          <p className="text-xs text-gray-400 mt-1">Contact the store to add wallet balance.</p>
        </div>
      </div>
      <div className="mt-8">
        <Footer data={[]} />
      </div>
    </div>
  );
};

export default WalletRechargePage;

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Header from '@common/Header';
import Footer from '@common/Footer';
import UserLoader from '@userpage-pages/UserLoader';

const DealsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  return (
    <div className="min-h-screen bg-white">
      {loading && <UserLoader />}
      <Header />
      <div className="pt-[160px] md:pt-20 px-4 py-8 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-sm text-gray-600 mb-4">
            <span className="cursor-pointer hover:text-green-700" onClick={() => navigate('/')}>Home</span>
            <span className="mx-2">{'>'}</span>
            <span className="text-gray-800 font-medium">Deals & Offers</span>
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-6">Deals & Offers</h1>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {/* Deal products will be displayed here */}
          </div>
        </div>
      </div>
      <Footer data={[]} />
    </div>
  );
};

export default DealsPage;

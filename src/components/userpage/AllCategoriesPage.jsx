import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchAllCategories } from '../../redux/slices/productSlice';
import Header from '@common/Header';
import Footer from '@common/Footer';
import { decodeHtml } from "@helper";
import { allApiWithHeaderToken } from '../../api/api';
import { API_CONSTANTS } from '../../constants/apiurl';

const TILE_COLORS = ['#fef9c3','#dcfce7','#dbeafe','#fce7f3','#ede9fe','#ffedd5','#d1fae5','#fef3c7','#e0f2fe','#f3e8ff'];

const AllCategoriesPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { categories, productsLoaded } = useSelector((state) => state.products);
  const [departments, setDepartments] = useState([]);
  const [activeDept, setActiveDept] = useState(null); // null = All

  useEffect(() => {
    if (!productsLoaded) {
      dispatch(fetchAllCategories());
    }
  }, [dispatch, productsLoaded]);

  useEffect(() => {
    allApiWithHeaderToken(API_CONSTANTS.DEPARTMENTS_URL, {}, 'get')
      .then(res => {
        const depts = res?.data || [];
        // Only show departments that have at least one category
        const withCats = depts.filter(d => d.categories && d.categories.length > 0);
        setDepartments(withCats);
      })
      .catch(() => setDepartments([]));
  }, []);

  // Build display categories: if dept selected, use dept.categories; else use redux categories
  const displayCategories = (() => {
    if (activeDept) {
      const dept = departments.find(d => d.id === activeDept);
      return dept ? dept.categories.map(c => ({ id: c.id, name: c.name, image_url: c.image_url, icon: c.icon })) : [];
    }
    return categories.map(c => ({
      id: c.id || c.category?.id,
      name: c.name || c.category?.name,
      image_url: c.image_url || c.category?.image_url,
      icon: c.icon,
    }));
  })();

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="pt-[160px] md:pt-20 pb-20 md:pb-8">
        <div className="p-4 md:p-6 mt-4 w-full max-w-screen-xl mx-auto">
          <div className="text-sm text-gray-600 mb-4">
            <span className="cursor-pointer hover:text-green-700" onClick={() => navigate('/')}>Home</span>
            <span className="mx-2">{'>'}</span>
            <span className="text-gray-800 font-medium">All Categories</span>
          </div>
          <div className="flex items-center gap-3 mb-4">
            <h1 className="text-xl md:text-2xl font-bold text-gray-900">All Categories</h1>
          </div>

          {departments.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-2 mb-5 scrollbar-hide">
              <button
                onClick={() => setActiveDept(null)}
                className={`flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                  activeDept === null
                    ? 'bg-green-600 text-white border-green-600'
                    : 'bg-white text-gray-700 border-gray-300 hover:border-green-500'
                }`}
              >
                All
              </button>
              {departments.map(dept => (
                <button
                  key={dept.id}
                  onClick={() => setActiveDept(dept.id)}
                  className={`flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                    activeDept === dept.id
                      ? 'bg-green-600 text-white border-green-600'
                      : 'bg-white text-gray-700 border-gray-300 hover:border-green-500'
                  }`}
                >
                  {decodeHtml(dept.name)}
                </button>
              ))}
            </div>
          )}

          {displayCategories.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <i className="ri-apps-line text-5xl mb-3"></i>
              <p className="text-sm">No categories found</p>
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-10 gap-3">
              {displayCategories.map((category, idx) => (
                <div
                  key={category.id || category.name}
                  onClick={() => navigate(`/category?id=${encodeURIComponent(category.name)}`)}
                  className="flex flex-col items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
                >
                  <div
                    className="w-full aspect-square rounded-2xl flex items-center justify-center overflow-hidden"
                    style={{ backgroundColor: TILE_COLORS[idx % TILE_COLORS.length] }}
                  >
                    {category.image_url ? (
                      <img
                        src={category.image_url}
                        alt={category.name}
                        className="w-3/4 h-3/4 object-contain"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <i className={`${category.icon || 'ri-restaurant-line'} text-2xl text-gray-600`}></i>
                    )}
                  </div>
                  <span className="text-[10px] md:text-xs font-semibold text-gray-700 text-center leading-tight">
                    {decodeHtml(category.name)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer data={[]} />
    </div>
  );
};

export default AllCategoriesPage;

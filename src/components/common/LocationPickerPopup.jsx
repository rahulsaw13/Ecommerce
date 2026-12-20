import { useState, useEffect, useRef, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { allApi } from '@api/api';
import { saveLocationToCookie, checkDeliveryAvailabilityLocal } from '@services/locationService';

const RECENT_KEY = 'srirammart_recent_locations';
const MAX_RECENT = 5;

const getGoogleServices = () => {
  const g = window.google?.maps?.places;
  if (!g) return null;
  return {
    autocomplete: new g.AutocompleteService(),
    geocoder: new window.google.maps.Geocoder(),
  };
};

const loadRecent = () => {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
};

const saveRecent = (location) => {
  try {
    const list = loadRecent().filter(l => l.shortName !== location.shortName);
    list.unshift({ shortName: location.shortName, address: location.address, latitude: location.latitude, longitude: location.longitude });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {}
};

const LocationPickerPopup = ({ isOpen, onClose, onLocationSelected, anchorRef, mandatory = false }) => {
  const companyInfo = useSelector((state) => state.company?.info);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState('');
  const [showLocationDeniedModal, setShowLocationDeniedModal] = useState(false);
  const [validating, setValidating] = useState(false);
  const [recentLocations, setRecentLocations] = useState([]);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [cardStyle, setCardStyle] = useState({});
  const autoDetectDoneRef = useRef(false);
  const searchTimeoutRef = useRef(null);
  const inputRef = useRef(null);
  const cardRef = useRef(null);
  const touchStartY = useRef(0);
  const touchMoved = useRef(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Position card below the anchor button on desktop
  useEffect(() => {
    if (!isOpen) return;
    if (isMobile) { setCardStyle({}); return; }
    if (anchorRef?.current) {
      const rect = anchorRef.current.getBoundingClientRect();
      setCardStyle({ position: 'fixed', top: rect.bottom + 8, left: Math.max(8, rect.left) });
    }
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [isOpen, isMobile, anchorRef]);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSearchResults([]);
      setError('');
      return;
    }
    setRecentLocations(loadRecent());
    // Auto-detect only on first mandatory open (no location set yet)
    if (mandatory && !autoDetectDoneRef.current) {
      autoDetectDoneRef.current = true;
      const timer = setTimeout(() => handleDetect(), 400);
      return () => clearTimeout(timer);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock body scroll on mobile
  useEffect(() => {
    if (!isOpen || !isMobile) return;
    const savedScrollY = window.scrollY;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.width = '100%';
    const vv = window.visualViewport;
    const reposition = () => {
      if (!cardRef.current) return;
      const keyboardHeight = vv ? Math.max(0, window.innerHeight - vv.height) : 0;
      cardRef.current.style.bottom = `${keyboardHeight}px`;
    };
    if (vv) vv.addEventListener('resize', reposition);
    reposition();
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, savedScrollY);
      if (vv) vv.removeEventListener('resize', reposition);
      if (cardRef.current) cardRef.current.style.bottom = '0px';
    };
  }, [isOpen, isMobile]);

  // Close on outside click (non-mandatory)
  useEffect(() => {
    if (!isOpen || mandatory) return;
    const handleClick = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target) &&
          anchorRef?.current && !anchorRef.current.contains(e.target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen, onClose, anchorRef, mandatory]);

  const validateAndSave = useCallback(async (lat, lng, shortName, fullAddress) => {
    setValidating(true);
    setError('');
    let deliveryAvailable = true;
    let branchId = null;
    try {
      const response = await allApi.get(`/user_dashboard/nearest_branch?latitude=${lat}&longitude=${lng}`);
      if (!response.data.available) {
        setError(response.data.message || "Sorry, we don't deliver to this location yet.");
        setValidating(false);
        return;
      }
      branchId = companyInfo?.branch_id ?? null;
    } catch (_) {
      const result = checkDeliveryAvailabilityLocal(lat, lng, companyInfo?.latitude, companyInfo?.longitude);
      deliveryAvailable = result.available;
    }
    if (!deliveryAvailable) {
      setError("Sorry, we don't deliver to this location yet.");
      setValidating(false);
      return;
    }
    const locationData = { latitude: lat, longitude: lng, shortName, address: fullAddress, branch_id: branchId };
    saveLocationToCookie(locationData);
    saveRecent(locationData);
    onLocationSelected(locationData);
    window.dispatchEvent(new CustomEvent('userLocationChanged', { detail: locationData }));
    onClose();
    setValidating(false);
  }, [onClose, onLocationSelected, companyInfo]);

  const handleDetect = () => {
    if (!navigator.geolocation) { setError('Geolocation not supported.'); return; }
    setDetecting(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async ({ coords: { latitude, longitude } }) => {
        try {
          const svc = getGoogleServices();
          if (svc) {
            svc.geocoder.geocode({ location: { lat: latitude, lng: longitude } }, (results, status) => {
              const addr = status === 'OK' && results?.[0];
              const shortName = addr
                ? (addr.address_components?.find(c => c.types.includes('sublocality_level_1') || c.types.includes('locality'))?.long_name || addr.formatted_address?.split(',')[0])
                : 'Your location';
              validateAndSave(latitude, longitude, shortName, addr?.formatted_address || '');
              setDetecting(false);
            });
          } else {
            await validateAndSave(latitude, longitude, 'Your location', '');
            setDetecting(false);
          }
        } catch {
          await validateAndSave(latitude, longitude, 'Your location', '');
          setDetecting(false);
        }
      },
      (err) => {
        setDetecting(false);
        if (err.code === 1) {
          setShowLocationDeniedModal(true);
        } else if (err.code === 2) {
          setError('Location unavailable. Please try again.');
        } else {
          setError('Could not detect location. Try again.');
        }
      },
      { timeout: 10000 }
    );
  };

  const searchNominatim = async (query) => {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=in&limit=5&addressdetails=1`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
    const data = await res.json();
    return data.map((item) => ({
      place_id: item.place_id,
      _isNominatim: true,
      _lat: parseFloat(item.lat),
      _lng: parseFloat(item.lon),
      description: item.display_name,
      structured_formatting: {
        main_text: item.display_name.split(',')[0],
        secondary_text: item.display_name.split(',').slice(1).join(',').trim(),
      },
    }));
  };

  const handleSearch = (query) => {
    setSearchQuery(query);
    setError('');
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!query.trim() || query.length < 3) { setSearchResults([]); return; }
    searchTimeoutRef.current = setTimeout(async () => {
      const svc = getGoogleServices();
      if (svc) {
        setSearching(true);
        svc.autocomplete.getPlacePredictions(
          { input: query, componentRestrictions: { country: 'in' } },
          async (predictions, status) => {
            const ok = window.google?.maps?.places?.PlacesServiceStatus?.OK;
            if (status === ok && predictions?.length) {
              setSearching(false);
              setSearchResults(predictions);
            } else {
              try {
                const results = await searchNominatim(query);
                setSearchResults(results);
              } catch { setSearchResults([]); }
              setSearching(false);
            }
          }
        );
      } else {
        setSearching(true);
        try {
          const results = await searchNominatim(query);
          setSearchResults(results);
        } catch { setSearchResults([]); }
        setSearching(false);
      }
    }, 400);
  };

  const handleSelectResult = async (result) => {
    setSearchResults([]);
    setSearchQuery('');
    if (result._isNominatim) {
      const shortName = result.structured_formatting?.main_text || result.description?.split(',')[0];
      await validateAndSave(result._lat, result._lng, shortName, result.description);
      return;
    }
    const svc = getGoogleServices();
    if (!svc) { setError('Could not get location details.'); return; }
    svc.geocoder.geocode({ placeId: result.place_id }, async (geoResults, status) => {
      if (status !== 'OK' || !geoResults?.[0]) { setError('Could not get location details.'); return; }
      const loc = geoResults[0].geometry.location;
      const shortName = result.structured_formatting?.main_text || result.description?.split(',')[0];
      await validateAndSave(loc.lat(), loc.lng(), shortName, result.description);
    });
  };

  const handleSelectRecent = async (loc) => {
    await validateAndSave(loc.latitude, loc.longitude, loc.shortName, loc.address || '');
  };

  if (!isOpen) return null;

  // Location permission denied modal
  if (showLocationDeniedModal) {
    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 px-4">
        <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
          <div className="flex flex-col items-center text-center mb-5">
            <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-3">
              <i className="ri-map-pin-off-line text-3xl text-red-500"></i>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">Location Access Blocked</h3>
            <p className="text-sm text-gray-500">Enable location to get faster delivery experience</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-4 mb-5">
            <p className="text-xs font-bold text-gray-700 mb-2">How to enable:</p>
            <ol className="text-xs text-gray-600 space-y-1.5 list-none">
              <li className="flex gap-2"><span className="text-gray-400 font-bold">1.</span> Click the <strong>lock</strong> icon in the browser address bar</li>
              <li className="flex gap-2"><span className="text-gray-400 font-bold">2.</span> Set <strong>Location</strong> → <strong>Allow</strong></li>
              <li className="flex gap-2"><span className="text-gray-400 font-bold">3.</span> Reload the page and try again</li>
            </ol>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowLocationDeniedModal(false)}
              className="flex-1 py-2.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-700"
            >
              Search Manually
            </button>
            <button
              onClick={() => { setShowLocationDeniedModal(false); window.location.reload(); }}
              className="flex-1 py-2.5 rounded-xl bg-green-600 text-white text-sm font-semibold"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showRecent = recentLocations.length > 0 && searchResults.length === 0 && !searchQuery;

  // ── MOBILE: bottom sheet ──────────────────────────────────────────────────
  if (isMobile) {
    return (
      <div
        className="fixed inset-0 z-[80]"
        style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        onTouchStart={(e) => { touchStartY.current = e.touches[0].clientY; touchMoved.current = false; }}
        onTouchMove={(e) => { if (Math.abs(e.touches[0].clientY - touchStartY.current) > 8) touchMoved.current = true; }}
        onClick={(e) => { if (!mandatory && !touchMoved.current && e.target === e.currentTarget) onClose(); }}
      >
        <div ref={cardRef} className="bg-white w-full rounded-t-3xl shadow-2xl overflow-y-auto" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, maxHeight: '85vh', zIndex: 81 }}>
          <div className="flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 rounded-full bg-gray-300"></div>
          </div>
          <div className="px-3 pb-5 pt-1">
            {/* Title */}
            <p className="font-bold text-gray-900 text-sm mb-3">Select delivery location</p>

            {/* Detect button — full width, prominent */}
            <button
              onClick={handleDetect}
              disabled={detecting || validating}
              className="w-full flex items-center gap-2 px-4 py-3 rounded-xl mb-3 disabled:opacity-60"
              style={{ backgroundColor: '#e8f5e9', border: '1.5px solid #4caf50' }}
            >
              {detecting
                ? <div className="w-4 h-4 border-2 border-green-600 border-t-transparent rounded-full animate-spin flex-shrink-0"></div>
                : <i className="ri-navigation-fill text-green-600 text-base flex-shrink-0"></i>}
              <div className="flex-1 text-left">
                <p className="text-xs font-bold text-green-700">{detecting ? 'Detecting your location…' : 'Use current location'}</p>
                {!detecting && <p className="text-[10px] text-green-600">Using GPS</p>}
              </div>
            </button>

            {/* Search input */}
            <div className="relative mb-3">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search for area, street name…"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-400"
                style={{ border: '1.5px solid #d1d5db', fontSize: '12px' }}
              />
              {searching && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <div className="w-3.5 h-3.5 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                </div>
              )}
            </div>

            {error && (
              <p className="text-red-600 text-xs mb-2 flex items-center gap-1">
                <i className="ri-error-warning-line flex-shrink-0"></i>{error}
              </p>
            )}
            {validating && (
              <p className="text-gray-500 text-xs mb-2 flex items-center gap-1">
                <div className="w-3 h-3 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                Checking delivery availability…
              </p>
            )}

            {/* Search results */}
            {searchResults.length > 0 && (
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                {searchResults.map((r, i) => (
                  <button key={r.place_id || i} onClick={() => handleSelectResult(r)} disabled={validating}
                    className="w-full flex items-center gap-2 px-3 py-2.5 border-b border-gray-100 last:border-0 hover:bg-gray-50 text-left disabled:opacity-60">
                    <i className="ri-map-pin-line text-gray-400 text-sm flex-shrink-0"></i>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-xs text-gray-900 truncate">{r.structured_formatting?.main_text || r.description?.split(',')[0]}</p>
                      <p className="text-[10px] text-gray-500 truncate">{r.structured_formatting?.secondary_text || ''}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Recent locations */}
            {showRecent && (
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase mb-2">Recent Locations</p>
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  {recentLocations.map((loc, i) => (
                    <button key={i} onClick={() => handleSelectRecent(loc)} disabled={validating}
                      className="w-full flex items-center gap-2 px-3 py-2.5 border-b border-gray-100 last:border-0 hover:bg-gray-50 text-left disabled:opacity-60">
                      <i className="ri-time-line text-gray-400 text-sm flex-shrink-0"></i>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs text-gray-900 truncate">{loc.shortName}</p>
                        {loc.address && <p className="text-[10px] text-gray-500 truncate">{loc.address}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── DESKTOP: floating card below header button ────────────────────────────
  return (
    <div className="fixed inset-0 z-[80]" onClick={(e) => { if (!mandatory && e.target === e.currentTarget) onClose(); }}>
      <div
        ref={cardRef}
        className="bg-white rounded-2xl shadow-2xl overflow-hidden"
        style={{ ...cardStyle, width: 500, border: '1px solid #e5e7eb' }}
      >
        <div className="p-5">
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="font-bold text-gray-900 text-base">Select delivery location</p>
              <p className="text-xs text-gray-500 mt-0.5">Delivery options vary by location</p>
            </div>
            {!mandatory && (
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                <i className="ri-close-line text-xl"></i>
              </button>
            )}
          </div>

          {/* Use current location — prominent green button */}
          <button
            onClick={handleDetect}
            disabled={detecting || validating}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl mb-4 disabled:opacity-60 transition-all"
            style={{ backgroundColor: '#e8f5e9', border: '1.5px solid #4caf50' }}
          >
            {detecting
              ? <div className="w-5 h-5 border-2 border-green-600 border-t-transparent rounded-full animate-spin flex-shrink-0"></div>
              : <i className="ri-navigation-fill text-green-600 text-lg flex-shrink-0"></i>}
            <div className="text-left">
              <p className="text-sm font-bold text-green-700">{detecting ? 'Detecting your location…' : 'Use current location'}</p>
              {!detecting && <p className="text-xs text-green-600">Using GPS</p>}
            </div>
          </button>

          {/* Search input */}
          <div className="relative mb-1">
            <i className="ri-search-line absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"></i>
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Search for area, street name…"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
              style={{ border: '1.5px solid #d1d5db' }}
            />
            {searching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="w-3.5 h-3.5 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
              </div>
            )}
          </div>

          {/* Error / validating */}
          {error && (
            <p className="text-red-600 text-sm mt-2 flex items-center gap-1.5">
              <i className="ri-error-warning-line flex-shrink-0"></i>{error}
            </p>
          )}
          {validating && (
            <p className="text-gray-500 text-sm mt-2 flex items-center gap-1.5">
              <div className="w-3.5 h-3.5 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
              Checking delivery availability…
            </p>
          )}

          {/* Search results */}
          {searchResults.length > 0 && (
            <div className="mt-3 border border-gray-200 rounded-xl overflow-hidden">
              {searchResults.map((r, i) => (
                <button key={r.place_id || i} onClick={() => handleSelectResult(r)} disabled={validating}
                  className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-100 last:border-0 hover:bg-gray-50 text-left disabled:opacity-60">
                  <i className="ri-map-pin-line text-gray-400 flex-shrink-0"></i>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-gray-900 truncate">{r.structured_formatting?.main_text || r.description?.split(',')[0]}</p>
                    <p className="text-xs text-gray-500 truncate">{r.structured_formatting?.secondary_text || ''}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Recent locations */}
          {showRecent && (
            <div className="mt-3">
              <p className="text-xs font-bold text-gray-400 uppercase mb-2">Recent Locations</p>
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                {recentLocations.map((loc, i) => (
                  <button key={i} onClick={() => handleSelectRecent(loc)} disabled={validating}
                    className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-100 last:border-0 hover:bg-gray-50 text-left disabled:opacity-60">
                    <i className="ri-time-line text-gray-400 flex-shrink-0"></i>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-gray-900 truncate">{loc.shortName}</p>
                      {loc.address && <p className="text-xs text-gray-500 truncate">{loc.address}</p>}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LocationPickerPopup;

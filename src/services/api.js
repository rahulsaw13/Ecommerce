// import axios from "axios";

// const API = axios.create({
//   baseURL: "http://localhost:8070/api/v1/ecommerce",
// });

// // Add tenant header automatically
// API.interceptors.request.use((config) => {
//   config.headers["X-Tenant-Domain"] = "localhost";
//   return config;
// });

// export default API;




import axios from "axios";

const API = axios.create({
  baseURL: (process.env.REACT_APP_BASE_URL || "") + "/api/v1/ecommerce",
});

// Interceptor to fix duplicate /api/v1/ in URLs
API.interceptors.request.use((config) => {
  if (config.url && config.url.includes('api/v1/')) {
    config.url = config.url.replace('api/v1/', '');
  }
  config.headers["X-Tenant-Domain"] = typeof window !== "undefined" ? window.location.hostname : "localhost";
  const token = localStorage.getItem("token");
  if (token) {
    let t = token;
    try { t = JSON.parse(token); } catch (e) {}
    const auth = String(t).startsWith("Bearer ") ? String(t) : `Bearer ${t}`;
    config.headers["Authorization"] = auth;
  }
  return config;
});

API.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("userDetails");
      window.location.href = "/sign-in";
    }
    return Promise.reject(err);
  }
);

export default API;
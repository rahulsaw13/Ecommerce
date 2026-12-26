import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { allApi } from "../../api/api";

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const LS_KEY = "catProductsCache_v1";

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const fresh = {};
    Object.entries(parsed).forEach(([catId, entry]) => {
      if (entry?.fetchedAt && now - entry.fetchedAt < CACHE_TTL) {
        fresh[catId] = entry;
      }
    });
    return fresh;
  } catch {
    return {};
  }
}

function saveToStorage(byId) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(byId));
  } catch {}
}

export const fetchCategoryProducts = createAsyncThunk(
  "categoryProducts/fetch",
  async (catId, { getState }) => {
    const res = await allApi.get(
      `/user_dashboard/all_active_products?page=0&size=50&categoryId=${catId}`
    );
    return { catId, items: res.data?.products || [] };
  },
  {
    // Synchronous guard: skip if already loading OR cache is still fresh.
    // condition runs before pending is dispatched, so double-dispatch on same catId
    // is blocked even when both dispatches happen in the same render cycle.
    condition: (catId, { getState }) => {
      const entry = getState().categoryProducts.byId[catId];
      if (entry?.loading) return false;
      if (entry?.fetchedAt && Date.now() - entry.fetchedAt < CACHE_TTL) return false;
      return true;
    },
  }
);

const categoryProductsSlice = createSlice({
  name: "categoryProducts",
  initialState: {
    byId: loadFromStorage(),
  },
  reducers: {
    clearAllCategoryCache: (state) => {
      state.byId = {};
      try { localStorage.removeItem(LS_KEY); } catch {}
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCategoryProducts.pending, (state, action) => {
        const catId = action.meta.arg;
        state.byId[catId] = {
          ...(state.byId[catId] || {}),
          loading: true,
        };
      })
      .addCase(fetchCategoryProducts.fulfilled, (state, action) => {
        const { catId, items } = action.payload;
        state.byId[catId] = { items, fetchedAt: Date.now(), loading: false };
        saveToStorage(state.byId);
      })
      .addCase(fetchCategoryProducts.rejected, (state, action) => {
        const catId = action.meta.arg;
        if (state.byId[catId]) {
          state.byId[catId] = {
            ...state.byId[catId],
            loading: false,
            items: state.byId[catId].items || [],
          };
        }
      });
  },
});

export const { clearAllCategoryCache } = categoryProductsSlice.actions;
export default categoryProductsSlice.reducer;

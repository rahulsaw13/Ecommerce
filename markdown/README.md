# Srimart Ecommerce Frontend

A modern React-based ecommerce storefront built with Create React App and CRACO, connecting to the DukanSarthi backend API.

## 🚀 Quick Start

### Prerequisites
- Node.js 16+ and npm
- Backend API running on `http://localhost:8070` (DukanSarthi Spring Boot)

### Installation & Setup
1. Clone the repository
2. Install dependencies: `npm install`
3. Copy environment file: `cp .env.example .env.local`
4. Configure environment variables in `.env.local`
5. Start development server: `npm start`

### Environment Variables
```bash
REACT_APP_BASE_URL=http://localhost:8070
REACT_APP_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

## 📁 Project Structure

```
src/
├── components/
│   ├── common/              # Reusable UI components
│   ├── common-sections/     # Page section components
│   ├── userpage/           # Storefront components
│   ├── admin-layouts/      # Admin dashboard layouts
│   └── delivery-agent/     # Delivery agent components
├── pages/                  # Top-level page components
├── redux/
│   └── slices/             # Redux state slices
├── services/               # API service layer
├── api/                    # Axios API clients
├── config/                 # App configuration
├── constants/              # API URLs and constants
├── locales/                # Internationalization files
├── styles/                 # Global styles and themes
└── utils/                  # Utility functions
```

## 🛠️ Available Scripts

```bash
npm start                # Start development server (port 3000)
npm run build:prod       # Production build
npm run build:local      # Build with local environment
npm test                 # Run test suite
PORT=3001 npm start      # Start on specific port
```

## 🔧 Tech Stack

- **Frontend Framework:** React 18 with hooks
- **Build Tool:** Create React App + CRACO
- **State Management:** Redux Toolkit + Zustand
- **Styling:** Tailwind CSS + PrimeReact
- **Routing:** React Router v6
- **API Client:** Axios
- **Internationalization:** react-i18next

## 🔌 Backend Integration

Connects to DukanSarthi Spring Boot backend via REST API:
- Base URL: `http://localhost:8070/api/v1/ecommerce`
- Tenant Header: `X-Tenant-Domain: localhost`
- Authentication: JWT tokens stored in localStorage

## 📚 Documentation

- [CLAUDE.md](CLAUDE.md) - Comprehensive project guide
- [tasks_completed.md](markdown/tasks_completed.md) - Completed tasks and fixes
- [update_guide.md](markdown/update_guide.md) - Module update guide
- [plan.md](markdown/plan.md) - Task planning methodology

## 🐛 Troubleshooting

### Common Issues
- **Category images not showing:** Check backend `getCategoryPageData` endpoint returns `image_url`
- **Products showing zero stock:** Verify `StockMasterRepository.getMaxYearInterval` returns `Integer`
- **Invalid dates in order history:** Check API date format and frontend `formatDate` function

### Build Issues
- Clear cache: `npm run clear-cache`
- Reinstall dependencies: `rm -rf node_modules && npm install`

## 🚀 Deployment

### Development
```bash
npm run build:local
# Serve build/ directory
```

### Production
```bash
npm run build:prod
# Deploy build/ directory to web server
```

### Production Server
```bash
tmux new -s react-frontend
PORT=3001 npm start
```

## 📞 Support

For backend-related issues, see the DukanSarthi repository at `F:\dukansarthi`.

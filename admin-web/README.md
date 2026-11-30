# Juristbot Admin (Vite + React)

## Run
```bash
npm install
npm run dev        # http://localhost:3012
```

## Build
```bash
npm run build      # output goes to /build (Dockerfile uses this)
npm run preview    # serve the production build locally
```

## API URL
Set `VITE_API_URL` in `.env.local` / `.env.dev` / `.env.prod`.
Every request goes through the shared axios instance in `src/component/config/config.js`
(call it with a path only, e.g. `axiosInstance.get("/admin/users")`).

## Notes (CRA -> Vite)
- Components that contain JSX now use the `.jsx` extension.
- `index.html` lives at the project root; the entry file is `src/main.jsx`.
- Every screen is lazy-loaded, so the first page downloads much less JavaScript.
- Node 18+ is required (the Dockerfile uses Node 20).

# Deployment checklist

Set these values in the backend hosting provider's secret/environment settings. Do not commit `.env` files.

- `DATABASE_URL`: managed PostgreSQL connection string
- `JWT_SECRET`: long random value
- `CORS_ORIGINS`: comma-separated frontend origin(s)
- `OPN_SECRET_KEY`: Opn secret API key, kept only on the backend
- `OPN_API_URL`: `https://api.omise.co` (use the provider's documented endpoint)

The payment route creates a PromptPay charge through Opn and stores its unique charge ID. The webhook receives the charge ID, retrieves the charge server-to-server using `OPN_SECRET_KEY`, and verifies the charge status, order ID, and amount before marking the order paid. Repeated callbacks are idempotent.

The current `vercel.json` routes the API and frontend, but Socket.IO requires a long-running Node process. Deploy the backend on a host that supports WebSocket upgrades, set `VITE_API_URL` and `VITE_SOCKET_URL` in the frontend build environment, and run `npm run migrate:deploy` during backend deployment. A serverless-only deployment will not provide reliable Socket.IO connections.
# Deploy the demo on Vercel and Render

This repository can be deployed as a static React frontend on Vercel and a Node API web service on Render. Deploy the API first so you can set its URL in Vercel.

## Before deploying

The API uses synthetic take-home data. It trusts `caller_id` and `role` from each request; these are not authenticated by the demo. CORS limits browser origins but is not authentication. Keep real student data and real user traffic off this public demo until authentication is added at the API boundary.

The action log is stored in a local JSONL file. Render's free service filesystem is ephemeral, so actions can disappear when the service spins down, restarts, or redeploys. This is fine for a demo; use a database or persistent storage for durable actions.

## 1. Deploy the API on Render

1. In Render, choose **New → Web Service** and connect `yishant11/alcovia-tool` from GitHub.
2. Choose branch `main`. Leave **Root Directory** blank so the service can read `data/` and the root `package.json`.
3. Use these settings:

   | Setting | Value |
   | --- | --- |
   | Runtime | Node |
   | Build command | `npm install --prefix backend` |
   | Start command | `npm start` |
   | Health check path | `/health` |

4. Create the service. Render supplies `PORT`; the API binds to `0.0.0.0` and uses that port.
5. Copy the service URL, for example `https://alcovia-tools-api.onrender.com`. Check that `/health` returns `{"ok":true,...}` and `/tools` returns eight tools.

## 2. Deploy the frontend on Vercel

1. In Vercel, import the same GitHub repository.
2. Set **Root Directory** to `frontend` and use the **Other** framework preset. The checked-in `frontend/vercel.json` sets the build command and output directory.
3. Add `ALCOVIA_API_URL` for the Production environment with the Render URL, without a trailing slash, such as `https://alcovia-tools-api.onrender.com`. Add it to Preview too if you will deploy preview branches.
4. Deploy. The build copies `index.html` and bundles the React app into `frontend/dist`.
5. Copy the production Vercel URL, such as `https://alcovia-tool.vercel.app`.

## 3. Allow the Vercel origin in Render

1. Open the Render service’s **Environment** settings.
2. Set `FRONTEND_ORIGIN` to the exact Vercel origin, with no path or trailing slash. For example: `https://alcovia-tool.vercel.app`.
3. Save the change and wait for Render to restart/redeploy.
4. If you also want a Vercel preview deployment to call the API, add its exact origin to `FRONTEND_ORIGIN`, comma-separated. Only add origins you control.

## 4. Verify

- Open the Vercel site. Its status should say **API connected**.
- Run `list_students` as parent `P004`; it should return `ST005` and `ST006`.
- Try `get_roadmap` as parent `P001` for `ST002`; the API should refuse with `forbidden`.
- Check Render logs if the frontend reports an API error. A `403` on the browser request usually means `FRONTEND_ORIGIN` does not exactly match the Vercel origin.
- On Render's free service, the first request after 15 minutes idle can take about a minute because the service spins back up. The local filesystem is also lost on spin-down/restart.

The frontend base URL is compiled into its static bundle from `ALCOVIA_API_URL`; changing that value in Vercel requires a new frontend deployment. CORS uses the exact origin(s) in `FRONTEND_ORIGIN`.

## References

- [Vercel: Configure a build](https://vercel.com/docs/builds/configure-a-build)
- [Vercel: Environment variables](https://vercel.com/docs/environment-variables)
- [Render: Web services](https://render.com/docs/web-services)
- [Render: Health checks](https://render.com/docs/health-checks)
- [Render: Free instance limitations](https://render.com/docs/free)

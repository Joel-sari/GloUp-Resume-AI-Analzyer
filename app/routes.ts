import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("/auth", "routes/auth.tsx"),
  route("/upload", "routes/upload.tsx"),
  route("/resume/:id", "routes/resume.tsx"),
  route("/rewards", "routes/rewards.tsx"),
  // the old address of the Rewards page
  route("/glo", "routes/glo.tsx"),
  // server-only endpoint: reads a job posting from a link
  route("/api/job-import", "routes/api.job-import.ts"),
] satisfies RouteConfig;

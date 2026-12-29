// PM2 ecosystem config for the Ayna server.
// Deploy path assumption: the full monorepo is cloned at /srv/ayna.
// Adjust cwd and script if you deploy to a different location.
//
// Quick start:
//   pm2 start ecosystem.config.cjs --env production
//   pm2 save
//   pm2 startup   # follow the printed command to auto-start on reboot

module.exports = {
  apps: [
    {
      name: "ayna-server",
      // npm run start runs tsx directly (see package.json)
      script: "npm",
      args: "run start",
      cwd: "/srv/ayna/apps/server",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "500M",
      env_production: {
        NODE_ENV: "production",
        // PORT, DB_PATH, TRUST_PROXY, EXPO_ACCESS_TOKEN are read from .env
      },
    },
  ],
};

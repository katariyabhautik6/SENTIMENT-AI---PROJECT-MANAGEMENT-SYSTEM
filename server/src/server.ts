import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ROLE_DEFINITIONS } from './constants/permissions.js';
import { INITIAL_PROJECT_TEMPLATES } from './constants/projectTemplates.js';
import { ProjectTemplate } from './models/ProjectTemplate.js';
import { Role } from './models/Role.js';
import { WorkspaceSettings } from './models/WorkspaceSettings.js';
import { initSocketServer } from './services/realtime.js';

async function ensureSystemDefaults() {
  for (const def of ROLE_DEFINITIONS) {
    await Role.updateOne(
      { name: def.name },
      {
        $setOnInsert: {
          name: def.name,
          description: def.description,
          permissions: def.permissions,
          isSystemRole: true,
        },
      },
      { upsert: true }
    );
  }

  for (const tpl of INITIAL_PROJECT_TEMPLATES) {
    await ProjectTemplate.updateOne(
      { name: tpl.name },
      {
        $setOnInsert: {
          ...tpl,
          isActive: true,
        },
      },
      { upsert: true }
    );
  }

  await WorkspaceSettings.updateOne(
    { key: 'default' },
    { $setOnInsert: { key: 'default', companyName: 'SENTIMENT AI' } },
    { upsert: true }
  );
}

async function bootstrap() {
  await connectDatabase();
  await ensureSystemDefaults();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`[SENTIMENT AI API] Listening on http://127.0.0.1:${env.port} (Socket.IO active)`);
  });
}

bootstrap().catch((err) => {
  console.error('[SENTIMENT AI API] Failed to start:', err);
  process.exit(1);
});

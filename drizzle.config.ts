import { defineConfig } from 'drizzle-kit';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'mysql',
  dbCredentials: {
    host: process.env.DB_API_HOST!,
    port: parseInt(process.env.DB_API_PORT || '3306'),
    user: process.env.DB_API_USER!,
    password: process.env.DB_API_PASSWORD!,
    database: process.env.DB_API_DATABASE!,
  },
}); // database será definido dinamicamente baseado no lote.json
  },
});
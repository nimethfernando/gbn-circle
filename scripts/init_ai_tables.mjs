import 'dotenv/config';
import mariadb from 'mariadb';

const rawUrl = (process.env.DATABASE_URL || '').trim();
const url = new URL(rawUrl.replace(/^mariadb:\/\//, 'mysql://'));

async function main() {
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    connectTimeout: 20000,
  });

  try {
    console.log('Connected to MariaDB. Creating AI tables safely (IF NOT EXISTS)...');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`AiConfig\` (
        \`id\` VARCHAR(191) NOT NULL DEFAULT 'default',
        \`provider\` VARCHAR(191) NOT NULL DEFAULT 'gemini',
        \`encryptedApiKey\` TEXT NOT NULL,
        \`keyHint\` VARCHAR(191) NOT NULL DEFAULT '',
        \`textModel\` VARCHAR(191) NOT NULL DEFAULT 'gemini-2.5-flash',
        \`imageModel\` VARCHAR(191) NOT NULL DEFAULT 'gemini-2.5-flash-image',
        \`customBaseUrl\` TEXT NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ AiConfig table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`AiChatSession\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`title\` VARCHAR(191) NOT NULL DEFAULT 'New AI Session',
        \`provider\` VARCHAR(191) NOT NULL DEFAULT 'gemini',
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ AiChatSession table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`AiChatMessage\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`sessionId\` VARCHAR(191) NOT NULL,
        \`role\` VARCHAR(191) NOT NULL,
        \`mode\` VARCHAR(191) NOT NULL DEFAULT 'blog',
        \`content\` LONGTEXT NOT NULL,
        \`generatedBlog\` LONGTEXT NULL,
        \`generatedImage\` LONGTEXT NULL,
        \`publishedBlogId\` VARCHAR(191) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        INDEX \`AiChatMessage_sessionId_idx\` (\`sessionId\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`AiChatMessage_sessionId_fkey\`
          FOREIGN KEY (\`sessionId\`) REFERENCES \`AiChatSession\`(\`id\`)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ AiChatMessage table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`MediaAsset\` (
        \`filename\` VARCHAR(191) NOT NULL,
        \`mimeType\` VARCHAR(191) NOT NULL,
        \`data\` LONGTEXT NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`filename\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ MediaAsset table ready');

    console.log('All AI tables initialized safely without touching any existing tables!');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Failed to initialize AI tables:', err);
  process.exit(1);
});

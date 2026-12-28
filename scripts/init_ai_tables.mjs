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

    async function ensureColumn(table, column, definition) {
      const existing = await conn.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
      );
      if (existing.length === 0) {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition};`);
      }
    }

    // Safely add Blog.tags & Blog.faqItems columns if missing
    await ensureColumn('Blog', 'tags', 'TEXT NULL');
    await ensureColumn('Blog', 'faqItems', 'LONGTEXT NULL');
    console.log('✓ Blog.tags & Blog.faqItems columns ready');

    // Safely add dual-AI + market-data provider + dynamic tokens columns to AiConfig if missing
    await ensureColumn('AiConfig', 'openaiEncryptedKey', 'TEXT NULL');
    await ensureColumn('AiConfig', 'openaiKeyHint', "VARCHAR(191) NOT NULL DEFAULT ''");
    await ensureColumn('AiConfig', 'openaiTextModel', "VARCHAR(191) NOT NULL DEFAULT 'gpt-4o-mini'");
    await ensureColumn('AiConfig', 'openaiImageModel', "VARCHAR(191) NOT NULL DEFAULT 'gpt-image-1'");
    await ensureColumn('AiConfig', 'geminiEncryptedKey', 'TEXT NULL');
    await ensureColumn('AiConfig', 'geminiKeyHint', "VARCHAR(191) NOT NULL DEFAULT ''");
    await ensureColumn('AiConfig', 'geminiTextModel', "VARCHAR(191) NOT NULL DEFAULT 'gemini-3.5-flash-lite'");
    await ensureColumn('AiConfig', 'geminiImageModel', "VARCHAR(191) NOT NULL DEFAULT 'gemini-3.1-flash-image'");
    await ensureColumn('AiConfig', 'finnhubEncryptedKey', 'TEXT NULL');
    await ensureColumn('AiConfig', 'finnhubKeyHint', "VARCHAR(191) NOT NULL DEFAULT ''");
    await ensureColumn('AiConfig', 'alphaVantageEncryptedKey', 'TEXT NULL');
    await ensureColumn('AiConfig', 'alphaVantageKeyHint', "VARCHAR(191) NOT NULL DEFAULT ''");
    await ensureColumn('AiConfig', 'dynamicTokens', 'LONGTEXT NULL');
    // Backfill existing single-provider key into provider-specific slot seamlessly
    await conn.query(`
      UPDATE \`AiConfig\`
      SET \`geminiEncryptedKey\` = \`encryptedApiKey\`,
          \`geminiKeyHint\` = \`keyHint\`,
          \`geminiTextModel\` = \`textModel\`,
          \`geminiImageModel\` = \`imageModel\`
      WHERE \`id\` = 'default'
        AND \`provider\` = 'gemini'
        AND (\`geminiEncryptedKey\` IS NULL OR \`geminiEncryptedKey\` = '')
        AND \`encryptedApiKey\` <> '';
    `);
    await conn.query(`
      UPDATE \`AiConfig\`
      SET \`openaiEncryptedKey\` = \`encryptedApiKey\`,
          \`openaiKeyHint\` = \`keyHint\`,
          \`openaiTextModel\` = \`textModel\`,
          \`openaiImageModel\` = \`imageModel\`
      WHERE \`id\` = 'default'
        AND \`provider\` = 'openai'
        AND (\`openaiEncryptedKey\` IS NULL OR \`openaiEncryptedKey\` = '')
        AND \`encryptedApiKey\` <> '';
    `);
    console.log('✓ AiConfig dual-key columns ready & backfilled');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`AiScheduleConfig\` (
        \`id\` VARCHAR(191) NOT NULL DEFAULT 'default',
        \`enabled\` BOOLEAN NOT NULL DEFAULT false,
        \`mode\` VARCHAR(191) NOT NULL DEFAULT 'interval',
        \`intervalHours\` INT NOT NULL DEFAULT 24,
        \`intervalMinutes\` INT NOT NULL DEFAULT 1440,
        \`dailyTimes\` VARCHAR(191) NOT NULL DEFAULT '09:00',
        \`timezoneOffsetMin\` INT NOT NULL DEFAULT 330,
        \`defaultCategory\` VARCHAR(191) NOT NULL DEFAULT 'Auto',
        \`autoPublish\` BOOLEAN NOT NULL DEFAULT true,
        \`topicPool\` LONGTEXT NULL,
        \`lastRunAt\` DATETIME(3) NULL,
        \`nextRunAt\` DATETIME(3) NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    await ensureColumn('AiScheduleConfig', 'intervalMinutes', 'INT NOT NULL DEFAULT 1440');
    console.log('✓ AiScheduleConfig table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`BlogNewsUpdate\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`blogId\` VARCHAR(191) NOT NULL,
        \`headline\` VARCHAR(191) NOT NULL,
        \`source\` VARCHAR(191) NOT NULL DEFAULT 'Market Wire',
        \`url\` TEXT NOT NULL,
        \`publishedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        INDEX \`BlogNewsUpdate_blogId_idx\` (\`blogId\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`BlogNewsUpdate_blogId_fkey\`
          FOREIGN KEY (\`blogId\`) REFERENCES \`Blog\`(\`id\`)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ BlogNewsUpdate table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`AiScheduledPost\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`topic\` VARCHAR(191) NOT NULL,
        \`instructions\` TEXT NULL,
        \`category\` VARCHAR(191) NOT NULL DEFAULT 'Auto',
        \`autoPublish\` BOOLEAN NOT NULL DEFAULT true,
        \`scheduledFor\` DATETIME(3) NOT NULL,
        \`status\` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
        \`publishedBlogId\` VARCHAR(191) NULL,
        \`errorMessage\` TEXT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        INDEX \`AiScheduledPost_status_scheduledFor_idx\` (\`status\`, \`scheduledFor\`),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    console.log('✓ AiScheduledPost table ready');

    console.log('All AI tables initialized safely without touching any existing tables!');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Failed to initialize AI tables:', err);
  process.exit(1);
});

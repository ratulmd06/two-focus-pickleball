import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const tracker = sqliteTable('tracker', {
  owner: text('owner').primaryKey(),
  version: integer('version').notNull().default(0),
  data: text('data').notNull(),
});

export const sharedTeam = sqliteTable('shared_team', {
  id: text('id').primaryKey(),
  version: integer('version').notNull().default(0),
  data: text('data').notNull(),
});

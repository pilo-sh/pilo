import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { COLLECTION_REPOSITORY } from './application/data.constants.js';
import type { CollectionRepository } from './application/data.types.js';
import { DefineCollection } from './application/define-collection.js';
import { FindUsableCollections } from './application/find-usable-collections.js';
import { GetCollection } from './application/get-collection.js';
import { ListCollections } from './application/list-collections.js';
import { PostgresCollectionRepository } from './infrastructure/postgres-collection.repository.js';
import { DataAdminController } from './presentation/http/data-admin.controller.js';

// Application data defined by the SaaS (ADR-014): collections, and which of them may receive keys
// with data scopes. Their records come with the runtime routes.
@Module({
  controllers: [DataAdminController],
  providers: [
    {
      provide: COLLECTION_REPOSITORY,
      useFactory: (db: Database) => new PostgresCollectionRepository(db),
      inject: [DATABASE],
    },
    {
      provide: DefineCollection,
      useFactory: (collections: CollectionRepository) => new DefineCollection(collections),
      inject: [COLLECTION_REPOSITORY],
    },
    {
      provide: GetCollection,
      useFactory: (collections: CollectionRepository) => new GetCollection(collections),
      inject: [COLLECTION_REPOSITORY],
    },
    {
      provide: FindUsableCollections,
      useFactory: (collections: CollectionRepository) => new FindUsableCollections(collections),
      inject: [COLLECTION_REPOSITORY],
    },
    {
      provide: ListCollections,
      useFactory: (collections: CollectionRepository) => new ListCollections(collections),
      inject: [COLLECTION_REPOSITORY],
    },
  ],
  // apps/api checks the collections of data scopes at key creation through this.
  exports: [FindUsableCollections],
})
export class DataModule {}

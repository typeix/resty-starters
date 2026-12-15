import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {User} from "@app/modules/data-store/entity/user.entity";
import {MongoEntityManager, MongoRepository} from "typeorm";

/**
 * `MongoDataSource` wraps the TypeORM `DataSource` so the rest of the application
 * never touches a connection directly. The `DataSource` itself is built by the
 * `@CreateProvider` factory, which needs a live server, so the accessors are
 * tested against a stub instead: what matters here is that each one reaches
 * through to the right part of the data source.
 *
 * The mongo data source differs from the sql one in exactly two places, and both
 * are asserted: the manager is `mongoManager` rather than `manager`, and the
 * repository accessor is `getMongoRepository` rather than the manager's.
 */
function mongoDataSourceWith() {
  const repository = {find: jest.fn()} as unknown as MongoRepository<User>;
  const mongoManager = {} as unknown as MongoEntityManager;
  const getMongoRepository = jest.fn(() => repository);
  const dataSource = {mongoManager, getMongoRepository} as any;
  const mongoDataSource = new MongoDataSource();
  Object.assign(mongoDataSource, {dataSource});
  return {mongoDataSource, mongoManager, repository, getMongoRepository};
}

describe("MongoDataSource", () => {

  describe("getDataSource", () => {
    it("hands back the data source the injector built", () => {
      const {mongoDataSource, mongoManager} = mongoDataSourceWith();
      expect(mongoDataSource.getDataSource().mongoManager).toBe(mongoManager);
    });
  });

  describe("getEntityManager", () => {
    it("exposes the mongo manager, not the relational one", () => {
      const {mongoDataSource, mongoManager} = mongoDataSourceWith();
      expect(mongoDataSource.getEntityManager()).toBe(mongoManager);
    });
  });

  describe("getMongoRepository", () => {
    it("asks the data source for the repository of the requested entity", () => {
      const {mongoDataSource, repository, getMongoRepository} = mongoDataSourceWith();
      expect(mongoDataSource.getMongoRepository(User)).toBe(repository);
      expect(getMongoRepository).toHaveBeenCalledWith(User);
    });
  });
});
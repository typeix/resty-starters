import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {User} from "@app/modules/data-store/entity/user.entity";
import {EntityManager, Repository} from "typeorm";

/**
 * `PgDataSource` wraps the TypeORM `DataSource` so the rest of the application
 * never touches a connection directly. The `DataSource` itself is built by the
 * `@CreateProvider` factory, which needs a live server, so the accessors are
 * tested against a stub instead: what matters here is that each one reaches
 * through to the right part of the data source.
 */
function pgDataSourceWith() {
  const repository = {find: jest.fn()} as unknown as Repository<User>;
  const manager = {getRepository: jest.fn(() => repository)} as unknown as EntityManager;
  const dataSource = {manager} as any;
  const pgDataSource = new PgDataSource();
  Object.assign(pgDataSource, {dataSource});
  return {pgDataSource, manager, repository};
}

describe("PgDataSource", () => {

  describe("getDataSource", () => {
    it("hands back the data source the injector built", () => {
      const {pgDataSource, manager} = pgDataSourceWith();
      expect(pgDataSource.getDataSource().manager).toBe(manager);
    });
  });

  describe("getEntityManager", () => {
    it("exposes the manager without making callers reach into the data source", () => {
      const {pgDataSource, manager} = pgDataSourceWith();
      expect(pgDataSource.getEntityManager()).toBe(manager);
    });
  });

  describe("getRepository", () => {
    it("asks the manager for the repository of the requested entity", () => {
      const {pgDataSource, manager, repository} = pgDataSourceWith();
      expect(pgDataSource.getRepository(User)).toBe(repository);
      expect(manager.getRepository).toHaveBeenCalledWith(User);
    });
  });
});

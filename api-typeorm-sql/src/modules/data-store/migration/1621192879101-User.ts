/**
 * Creates the `user` table and seeds two rows.
 *
 * Table and column names are written by hand here, so `"user"` is quoted: `USER` is
 * a reserved word in Postgres and an unquoted insert would not parse.
 *
 * The class name carries the timestamp TypeORM uses to order migrations, so it must
 * not be renamed. `migrationsRun` in `ormconfig.json` applies this migration on boot,
 * which is why the API has data to list without a separate seed script.
 */

import {MigrationInterface, QueryRunner, Table} from "typeorm";

export class User1621192879101 implements MigrationInterface {

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: "user",
      columns: [
        {
          name: "id",
          type: "int",
          isGenerated: true,
          generationStrategy: "increment",
          isPrimary: true
        },
        {
          name: "firstName",
          type: "varchar"
        },
        {
          name: "lastName",
          type: "varchar"
        },
        {
          name: "age",
          type: "int"
        }
      ]
    }));
    await queryRunner.query(`
      INSERT INTO "user" ("firstName", "lastName", age)
      VALUES ('Igor', 'Surname', 100),
             ('Igor', 'Surname', 100);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("user");
  }

}

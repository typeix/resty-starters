/**
 * Composition root of the starter.
 *
 * Declares the two root controllers (assets and pages) and the services they share:
 * the cache, the url store behind the dynamic rule, the template engine and one
 * logger instance. Sharing them here, instead of per module, is what lets a request
 * scoped controller see the same cache the interceptor wrote to.
 *
 * `afterConstruct` is where the dynamic rule is added, because a rule needs the
 * injector and a prebuilt handler — neither exists yet while the decorator is being
 * evaluated, only after the injector has constructed this class.
 */

import {
  IAfterConstruct,
  Inject,
  Router,
  RootModule,
  Logger,
  createRouteHandler,
  createRouteDefinition,
  GET, Injector
} from "@typeix/resty";
import {AssetsLoaderService} from "@app/components/assets-loader.service";
import {AssetsController} from "@app/controllers/assets.controller";
import {HomeController} from "@app/controllers/home.controller";
import {AdminModule} from "@app/modules/admin/admin.module";
import {TemplateEngineService} from "@app/components/templating-engine.service";
import {InMemoryCacheService} from "@app/components/in-memory-cache.service";
import {DynamicRouteRule} from "@app/components/dynamic-route.rule";
import {UrlDataStoreService} from "@app/components/url-data-store.service";
import {FileUploadModule} from "@app/modules/file-upload/file-upload.module";

/**
 * Application entry point
 * @constructor
 * @function
 * @name Application
 *
 * @description
 * \@Module is used to define application entry point class
 */
@RootModule({
  imports: [AdminModule, FileUploadModule], // bootstrap in recursive top level order
  controllers: [AssetsController, HomeController], // no order
  providers: [AssetsLoaderService],
  shared_providers: [
    InMemoryCacheService,
    UrlDataStoreService,
    TemplateEngineService,
    {
      provide: Logger,
      useFactory: () => new Logger({
        options: {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true
            }
          }
        }
      })
    },
    Router
  ]
})
export class Application implements IAfterConstruct {

  @Inject() router: Router;
  @Inject() injector: Injector;
  /**
   * @function
   * @name Application#afterConstruct
   *
   * @description
   * After construct use injected values to define some behavior at entry point
   * Defining main route, all routes are processed
   */
  afterConstruct() {
    this.router.addRule(
      DynamicRouteRule,
      {
        injector: this.injector,
        method: "GET",
        path: "This is ignored in dynamic router",
        handler: createRouteHandler(
          createRouteDefinition(
            {
              name: "actionIndex",
              decorator: GET
            },
            HomeController
          )
        )
      }
    );
  }
}

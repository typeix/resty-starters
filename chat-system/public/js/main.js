/**
 * Entry point.
 *
 * A module script is deferred by definition, so the DOM is parsed by the time
 * this runs — there is no `DOMContentLoaded` dance. The only job here is to hand
 * the server-rendered payload to the application and start it.
 */
import {Application} from "./app/application.js";

new Application(window.CHAT || {}).start();

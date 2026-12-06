/**
 * Manual Jest mock for the `mime` package.
 *
 * `AssetsController` asks `mime` for the content type of the file it served, and the
 * real module answers from the extension. The asset test asserts on the `Content-Type`
 * header, so a fixed answer keeps that assertion independent of the mime database
 * shipped with the platform. Activated by `jest.mock("mime")` in the unit spec.
 */

export const getType = () => "application/icon";

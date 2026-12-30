# Steadfast Courier Setup for DashCommerce

This sandboxed companion displays installation instructions in the EmDash admin. It does not request network access, storage, credentials or access to customer records. The [native package](https://www.npmjs.com/package/@anwarulislam/dashcommerce-steadfast) handles actual courier operations.

## Development

Use Node 24 and run the following from this directory.

```sh
npm ci
npm test
npm run bundle
```

The tests check the native installation command, link destinations, declared permissions and compatibility with EmDash's block renderer. Keep version references aligned with the native release. The two packages are independently versioned. Build the sandbox with the pinned CLI, sign in to the publisher account in the manifest and use the registry CLI to submit each new version for review. Never place publisher credentials in this repository.

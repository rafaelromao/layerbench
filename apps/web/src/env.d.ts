interface ImportMetaEnv {
  /** The sign-in server's origin when it is not the page's own; see `vite.config.ts`. */
  readonly VITE_AUTH_ORIGIN?: string;
  /**
   * The origin of the site's own public pages when it is not production's; see `share-decision.ts`.
   * Such a site keeps documents in gists of its own; see `github-api.ts`.
   */
  readonly VITE_PUBLIC_ORIGIN?: string;
  /** The app's Cloudflare Web Analytics site token, public; unset loads no beacon. */
  readonly VITE_WEB_ANALYTICS_TOKEN?: string;
  /**
   * The commit the deployed app was built from, set by the deploy's build; unset elsewhere. A
   * proposal merged after it has not reached the Library of this app yet; see `proposals.ts`.
   */
  readonly VITE_BUILD_COMMIT?: string;
}

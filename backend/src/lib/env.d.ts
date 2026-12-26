declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

/** Text files arrive as gzip in base64; see scripts/bundle.ts. */
declare module '*.txt' {
  const compressed: string;
  export default compressed;
}

declare module "plotly.js-finance-dist-min" {
  const api: {
    react(
      element: HTMLElement,
      data: object[],
      layout: object,
      config: object,
    ): Promise<unknown>;
    purge(element: HTMLElement): void;
    downloadImage(
      element: HTMLElement,
      options: { format: "svg"; filename: string },
    ): Promise<string>;
  };
  export default api;
}

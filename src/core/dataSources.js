// Źródła data/*.json spakowane przez Vite (działa też w Electronie z file://).
const modules = import.meta.glob('../../data/*.json', { import: 'default' });

export const dataSources = Object.fromEntries(
  Object.entries(modules).map(([path, loader]) => [
    path.split('/').pop().replace('.json', ''),
    loader,
  ]),
);

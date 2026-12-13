const enDesarrollo = typeof window !== 'undefined' && window.location.port === '4200';

export const environment = {
  production: !enDesarrollo,
  apiUrl: enDesarrollo ? `http://${window.location.hostname}:8080/api` : '/api'
};

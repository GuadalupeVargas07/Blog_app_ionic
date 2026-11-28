import { ApiConfigService } from './api-config.service';

describe('ApiConfigService', () => {
  let service: ApiConfigService;

  beforeEach(() => {
    localStorage.clear();
    service = new ApiConfigService();
  });

  it('persists the server as JSON and builds the API URL from it', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(JSON.parse(localStorage.getItem('api_server_config') ?? '{}')).toEqual({
      protocol: 'http',
      host: '192.168.1.45',
      port: '8080',
    });
    expect(service.getApiBaseUrl()).toBe('http://192.168.1.45:8080/API_aplicacion1');
  });

  it('accepts a laptop IPv4 and its HTTP port from the login input', () => {
    expect(service.setServerOrigin('192.168.1.66:80'))
      .toBe('http://192.168.1.66/API_aplicacion1');
    expect(service.getServerOriginInput()).toBe('http://192.168.1.66:80');
  });

  it('does not default to localhost when no server is saved', () => {
    expect(() => service.getApiBaseUrl()).toThrowError(/Configura la IP/);
  });

  it('rejects the MySQL port as an API port', () => {
    expect(() => service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '3306' }))
      .toThrowError(/puerto de MySQL/);
    expect(() => service.setServerOrigin('192.168.1.45:3306'))
      .toThrowError(/puerto de MySQL/);
  });

  it('rewrites localhost image URLs to the configured server', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(service.resolveAssetUrl('http://localhost/API_aplicacion1/uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
  });

  it('resolves root-relative upload paths under the API directory', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(service.resolveAssetUrl('/uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
    expect(service.resolveAssetUrl('uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
  });

  it('adds the API directory to root-relative uploads on localhost URLs', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(service.resolveAssetUrl('http://localhost/uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
  });

  it('uses the configured server for saved API upload URLs from an old host', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(service.resolveAssetUrl('http://192.168.1.20/API_aplicacion1/uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
    expect(service.resolveAssetUrl('http://192.168.1.20/uploads/photo.jpg'))
      .toBe('http://192.168.1.45:8080/API_aplicacion1/uploads/photo.jpg');
  });

  it('preserves data URIs, blob URIs, and local asset paths unchanged', () => {
    service.saveServerConfig({ protocol: 'http', host: '192.168.1.45', port: '8080' });

    expect(service.resolveAssetUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(service.resolveAssetUrl('blob:http://localhost/uuid-1234')).toBe('blob:http://localhost/uuid-1234');
    expect(service.resolveAssetUrl('assets/img/avatar.png')).toBe('assets/img/avatar.png');
    expect(service.resolveAssetUrl('/assets/icon/favicon.png')).toBe('/assets/icon/favicon.png');
  });
});
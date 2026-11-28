import { TestBed } from '@angular/core/testing';
import { ApiCacheService } from './api-cache.service';
import { ApiConfigService } from './api-config.service';
import { HmApiService, SharedCapture } from './hm-api.service';

describe('HmApiService', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('api_server_config', JSON.stringify({
      protocol: 'http',
      host: '192.168.1.74',
      port: '80',
    }));
  });

  it('re-resolves cached capture URLs against the configured server', async () => {
    const cachedCaptures: SharedCapture[] = [
      {
        id: 1,
        user_id: 5,
        imageUrl: 'http://192.168.56.1/API_aplicacion1/uploads/photo.jpg',
        caption: 'foto',
        location: '',
        date: '',
      },
      {
        id: 2,
        user_id: 5,
        imageUrl: 'http://localhost/API_aplicacion1/uploads/another-photo.jpg',
        caption: 'otra foto',
        location: '',
        date: '',
      },
    ];
    const cache = {
      load: async () => cachedCaptures,
    };

    TestBed.configureTestingModule({
      providers: [
        HmApiService,
        ApiConfigService,
        { provide: ApiCacheService, useValue: cache },
      ],
    });

    const captures = await TestBed.inject(HmApiService).getCaptures(5);

    expect(captures.map((capture) => capture.imageUrl)).toEqual([
      'http://192.168.1.74/API_aplicacion1/uploads/photo.jpg',
      'http://192.168.1.74/API_aplicacion1/uploads/another-photo.jpg',
    ]);
  });
});

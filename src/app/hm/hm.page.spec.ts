import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, ToastController } from '@ionic/angular';
import { Router } from '@angular/router';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { ApiCacheService } from '../services/api-cache.service';
import { ApiConfigService } from '../services/api-config.service';
import { HmApiService } from '../services/hm-api.service';
import { HmPage } from './hm.page';

describe('HmPage', () => {
  let component: HmPage;
  let fixture: ComponentFixture<HmPage>;
  let api: jasmine.SpyObj<HmApiService>;
  let alertController: jasmine.SpyObj<AlertController>;
  let alertOptions: jasmine.SpyObj<HTMLIonAlertElement>;

  beforeEach(async () => {
    localStorage.setItem('user', JSON.stringify({ id: 5, nombre: 'Prueba' }));
    api = jasmine.createSpyObj<HmApiService>('HmApiService', [
      'getDiary', 'getCaptures', 'getMoods', 'addDiary', 'updateDiary',
      'addCapture', 'updateCapture', 'addMood', 'updateMood',
      'deleteDiary', 'deleteCapture', 'deleteMood',
    ]);
    api.getDiary.and.resolveTo([]);
    api.getCaptures.and.resolveTo([]);
    api.getMoods.and.resolveTo([]);
    api.addDiary.and.resolveTo({});
    alertOptions = jasmine.createSpyObj<HTMLIonAlertElement>('Alert', ['present', 'onDidDismiss']);
    alertOptions.present.and.resolveTo();
    alertOptions.onDidDismiss.and.resolveTo({});
    alertController = jasmine.createSpyObj<AlertController>('AlertController', ['create']);
    alertController.create.and.resolveTo(alertOptions);

    spyOn(Network, 'getStatus').and.resolveTo({ connected: true, connectionType: 'wifi' });
    spyOn(Network, 'addListener').and.resolveTo({ remove: async () => undefined });
    await Preferences.remove({ key: 'pending_diary_drafts_5' });

    await TestBed.configureTestingModule({
      imports: [HmPage],
      providers: [
        { provide: HmApiService, useValue: api },
        { provide: ApiConfigService, useValue: { resolveAssetUrl: () => null } },
        { provide: ApiCacheService, useValue: { clearFallback: () => undefined, fallbackMessage: () => null } },
        { provide: ToastController, useValue: { create: async () => ({ present: async () => undefined }) } },
        { provide: AlertController, useValue: alertController },
        { provide: Router, useValue: { navigate: async () => true } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HmPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(async () => {
    await Preferences.remove({ key: 'pending_diary_drafts_5' });
    localStorage.removeItem('user');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('stores a valid diary entry locally without calling the API while offline', async () => {
    component.usuario.set({ id: 5, nombre: 'Prueba' });
    component.isConnected.set(false);
    component.diaryForm = { title: 'Sin señal', excerpt: 'Entrada de prueba', readTime: '' };
    expect(component.canPublish()).toBeTrue();
    expect(component.isConnected()).toBeFalse();

    await component.publish();

    expect(api.addDiary).not.toHaveBeenCalled();
    const savedValue = await Preferences.get({ key: 'pending_diary_drafts_5' });
    const savedDrafts = JSON.parse(savedValue.value ?? '[]');
    expect(savedDrafts.length).toBe(1);
    expect(savedDrafts[0]).toEqual(jasmine.objectContaining({
      user_id: 5,
      title: 'Sin señal',
      excerpt: 'Entrada de prueba',
    }));
    expect(component.entries()[0].pendingSync).toBeTrue();
  });

  it('blocks photo access below 20 percent and allows it at the 20 percent threshold', async () => {
    const fileInput = document.createElement('input');
    const openFilePicker = spyOn(fileInput, 'click');
    component.batteryLevel.set(0.19);
    component.setMode('foto');
    expect(component.mode()).toBe('diario');
    await component.addPhoto(fileInput);
    expect(openFilePicker).not.toHaveBeenCalled();

    component.batteryLevel.set(0.2);
    component.setMode('foto');
    expect(component.mode()).toBe('foto');
    await component.addPhoto(fileInput);
    expect(openFilePicker).toHaveBeenCalled();
  });

  it('shows the recommendation modal only when connection returns after being offline', async () => {
    await component.handleConnectionChange(false);
    await component.handleConnectionChange(true);

    expect(alertController.create).toHaveBeenCalled();
    expect(alertController.create).toHaveBeenCalledWith(
      jasmine.objectContaining({ header: 'Conexión restablecida' })
    );
  });

  it('removes a local draft only after the server accepts it', async () => {
    component.usuario.set({ id: 5, nombre: 'Prueba' });
    component.isConnected.set(true);
    await Preferences.set({
      key: 'pending_diary_drafts_5',
      value: JSON.stringify([{
        localId: 123,
        user_id: 5,
        title: 'Pendiente',
        excerpt: 'Texto guardado sin conexión',
        readTime: '1 min',
        date: new Date().toISOString(),
      }]),
    });

    await component.syncPendingDiaryDrafts();

    expect(api.addDiary).toHaveBeenCalledWith(jasmine.objectContaining({
      user_id: 5,
      title: 'Pendiente',
    }));
    expect(await Preferences.get({ key: 'pending_diary_drafts_5' })).toEqual({ value: '[]' });
    expect(component.syncingDrafts()).toBeFalse();
  });

  it('gets and displays coordinates when location is requested', async () => {
    const getCurrentPosition = spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake((success) => {
      success({
        timestamp: Date.now(),
        coords: {
          latitude: 24.0277,
          longitude: -104.6532,
          accuracy: 10,
          altitudeAccuracy: null,
          altitude: null,
          speed: null,
          heading: null,
          toJSON: () => ({}),
        },
        toJSON: () => ({}),
      });
    });

    await component.addLocation();

    expect(getCurrentPosition).toHaveBeenCalled();
    expect(component.captureCoordinates()).toEqual({ latitude: 24.0277, longitude: -104.6532 });
    expect(component.captureForm.location).toBe('24.027700, -104.653200');
    expect(component.locationMapUrl()).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.0277,-104.6532'
    );
    expect(component.gettingLocation()).toBeFalse();
  });

  it('does not set coordinates when browser location permission is denied', async () => {
    const getCurrentPosition = spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake((success, error) => {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });

    await component.addLocation();

    expect(getCurrentPosition).toHaveBeenCalled();
    expect(component.captureCoordinates()).toBeNull();
    expect(component.gettingLocation()).toBeFalse();
  });
});

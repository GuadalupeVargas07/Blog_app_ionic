import { Component, OnDestroy, OnInit, ViewChild, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AlertController, IonContent, IonIcon, IonSpinner, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  menuOutline,
  personCircleOutline,
  cameraOutline,
  sparklesOutline,
  pricetagOutline,
  chevronDownOutline,
  chevronUpOutline,
  compassOutline,
  searchOutline,
  albumsOutline,
  timeOutline,
  optionsOutline,
  starOutline,
  arrowForwardOutline,
  locationOutline,
  imagesOutline,
  moonOutline,
  bookOutline,
  homeOutline,
  home,
  add,
  gridOutline,
  personOutline,
  closeOutline,
  statsChartOutline,
  serverOutline,
  bluetoothOutline,
  cloudUploadOutline,
  logOutOutline,
  shuffleOutline,
  createOutline,
  trashOutline,
} from 'ionicons/icons';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import type { PluginListenerHandle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import {
  HmApiService,
  DiaryEntry,
  SharedCapture,
  MoodEntry,
} from '../services/hm-api.service';
import { ApiConfigService } from '../services/api-config.service';
import { ApiCacheService } from '../services/api-cache.service';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // mismo límite que captures.php
const LOW_BATTERY_THRESHOLD = 0.2;
const PENDING_DIARY_KEY_PREFIX = 'pending_diary_drafts_';

interface PendingDiaryDraft {
  localId: number;
  user_id: number;
  title: string;
  excerpt: string;
  readTime: string;
  date: string;
}

type DisplayDiaryEntry = DiaryEntry & { pendingSync?: boolean };

interface LocationCoordinates {
  latitude: number;
  longitude: number;
}

export type ComposerMode = 'diario' | 'foto' | 'animo';
export type QuickPanelMode = 'none' | 'buscar' | 'todas' | 'recuerdos';

export interface TimelineItem {
  type: ComposerMode;
  id: number;
  date: string;
  title: string;
  subtitle: string;
  badge: string;
  imageUrl?: string;
  pendingSync?: boolean;
  raw: DisplayDiaryEntry | SharedCapture | MoodEntry;
}

@Component({
  selector: 'app-hm',
  templateUrl: './hm.page.html',
  styleUrls: ['./hm.page.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, IonContent, IonIcon, IonSpinner],
})
export class HmPage implements OnInit, OnDestroy {
  private readonly api = inject(HmApiService);
  private readonly apiConfig = inject(ApiConfigService);
  private readonly apiCache = inject(ApiCacheService);
  private readonly toastController = inject(ToastController);
  private readonly alertController = inject(AlertController);
  private readonly router = inject(Router);

  @ViewChild(IonContent) content?: IonContent;

  usuario = signal<any | null>(null);
  entries = signal<DisplayDiaryEntry[]>([]);
  captures = signal<SharedCapture[]>([]);
  moods = signal<MoodEntry[]>([]);

  quickNavExpanded = signal(true);
  menuOpen = signal(false);
  quickPanel = signal<QuickPanelMode>('none');
  searchQuery = signal('');
  searchFilter = signal<'all' | ComposerMode>('all');
  allFilter = signal<'all' | ComposerMode>('all');
  featuredMemoryIndex = signal(0);
  publishing = signal(false);
  syncingDrafts = signal(false);
  readonly isConnected = signal(false);
  readonly batteryLevel = signal<number | null>(null);
  readonly isBatterySaver = computed(() => {
    const level = this.batteryLevel();
    return level === null || level < LOW_BATTERY_THRESHOLD;
  });

  // Tipo de publicación activo: cada uno llena una tabla distinta
  mode = signal<ComposerMode>('diario');

  // diary_entries (title, excerpt, read_time)
  diaryForm = { title: '', excerpt: '', readTime: '' };

  // shared_captures (image_url <- archivo, caption, location)
  captureForm = { caption: '', location: '' };
  captureCoordinates = signal<LocationCoordinates | null>(null);
  gettingLocation = signal(false);
  pendingPhoto = signal<File | null>(null);
  pendingPhotoPreview = signal<string | null>(null);

  // mood_entries (name, vibe, energy, music)
  moodForm = { name: '', vibe: '', energy: 50, music: '' };
  readonly vibeOptions = ['Calma', 'Nocturna', 'Intensa', 'Nostálgica', 'Creativa', 'Enérgica'];

  editingItem = signal<{ type: ComposerMode; id: number } | null>(null);
  selectedMenu = signal<{ type: ComposerMode; id: number } | null>(null);
  previewItem = signal<
    | {
        type: ComposerMode;
        id: number;
        title?: string;
        excerpt?: string;
        date?: string;
        readTime?: string;
        caption?: string;
        location?: string;
        imageUrl?: string;
        name?: string;
        vibe?: string;
        energy?: number;
        music?: string;
      }
    | null
  >(null);

  orderedEntries = computed(() =>
    [...this.entries()].sort((a, b) => this.sortByDateDesc(a.date, b.date) || Number(b.id) - Number(a.id))
  );
  orderedCaptures = computed(() =>
    [...this.captures()].sort((a, b) => this.sortByDateDesc(a.date, b.date) || Number(b.id) - Number(a.id))
  );
  orderedMoods = computed(() =>
    [...this.moods()].sort((a, b) => this.sortByDateDesc(a.date, b.date) || Number(b.id) - Number(a.id))
  );

  latestEntry = computed(() => this.orderedEntries()[0] ?? null);
  latestCapture = computed(() => this.orderedCaptures()[0] ?? null);
  latestMood = computed(() => this.orderedMoods()[0] ?? null);
  daysRegistered = computed(() => this.entries().length);
  photosCount = computed(() => this.captures().length);
  profilePhoto = computed(() => this.usuario()?.foto_perfil || this.usuario()?.foto || null);
  displayName = computed(() => this.usuario()?.nombre || 'Mi perfil');

  allTimelineItems = computed<TimelineItem[]>(() => {
    const diaryItems: TimelineItem[] = this.entries().map((entry) => ({
      type: 'diario',
      id: Number(entry.id),
      date: entry.date,
      title: entry.title,
      subtitle: entry.excerpt,
      badge: entry.readTime || 'Diario',
      pendingSync: entry.pendingSync,
      raw: entry,
    }));

    const captureItems: TimelineItem[] = this.captures().map((capture) => ({
      type: 'foto',
      id: Number(capture.id),
      date: capture.date,
      title: capture.caption || 'Foto compartida',
      subtitle: capture.location || 'Sin ubicación',
      badge: 'Foto',
      imageUrl: capture.imageUrl,
      raw: capture,
    }));

    const moodItems: TimelineItem[] = this.moods().map((mood) => ({
      type: 'animo',
      id: Number(mood.id),
      date: mood.date,
      title: mood.name,
      subtitle: [mood.vibe, mood.music].filter(Boolean).join(' · ') || 'Estado de ánimo',
      badge: `${mood.energy}% energía`,
      raw: mood,
    }));

    return [...diaryItems, ...captureItems, ...moodItems].sort(
      (a, b) => this.sortByDateDesc(a.date, b.date) || b.id - a.id
    );
  });

  filteredSearchResults = computed<TimelineItem[]>(() => {
    const query = this.normalizeText(this.searchQuery());
    const filter = this.searchFilter();

    return this.allTimelineItems().filter((item) => {
      if (filter !== 'all' && item.type !== filter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = this.normalizeText(
        `${item.title} ${item.subtitle} ${item.badge} ${item.date}`
      );
      return haystack.includes(query);
    });
  });

  filteredAllItems = computed<TimelineItem[]>(() => {
    const filter = this.allFilter();
    if (filter === 'all') {
      return this.allTimelineItems();
    }
    return this.allTimelineItems().filter((item) => item.type === filter);
  });

  pastMemories = computed<TimelineItem[]>(() => {
    const items = this.allTimelineItems();
    if (!items.length) return [];

    const todayKey = this.localDateKey(new Date());
    const older = items.filter((item) => {
      const parsed = item.date ? new Date(item.date) : null;
      if (!parsed || Number.isNaN(parsed.getTime())) return false;
      return this.localDateKey(parsed) < todayKey;
    });

    return older.length ? older : items;
  });

  hasOlderMemories = computed(() => {
    const todayKey = this.localDateKey(new Date());
    return this.allTimelineItems().some((item) => {
      const parsed = item.date ? new Date(item.date) : null;
      return parsed && !Number.isNaN(parsed.getTime()) && this.localDateKey(parsed) < todayKey;
    });
  });

  featuredMemory = computed<TimelineItem | null>(() => {
    const items = this.pastMemories();
    if (!items.length) return null;
    const index = Math.abs(this.featuredMemoryIndex()) % items.length;
    return items[index];
  });

  constructor() {
    addIcons({
      'menu-outline': menuOutline,
      'person-circle-outline': personCircleOutline,
      'camera-outline': cameraOutline,
      'sparkles-outline': sparklesOutline,
      'pricetag-outline': pricetagOutline,
      'chevron-down-outline': chevronDownOutline,
      'chevron-up-outline': chevronUpOutline,
      'compass-outline': compassOutline,
      'search-outline': searchOutline,
      'albums-outline': albumsOutline,
      'time-outline': timeOutline,
      'options-outline': optionsOutline,
      'star-outline': starOutline,
      'arrow-forward-outline': arrowForwardOutline,
      'location-outline': locationOutline,
      'images-outline': imagesOutline,
      'moon-outline': moonOutline,
      'book-outline': bookOutline,
      'home-outline': homeOutline,
      home,
      add,
      'grid-outline': gridOutline,
      'person-outline': personOutline,
      'close-outline': closeOutline,
      'stats-chart-outline': statsChartOutline,
      'server-outline': serverOutline,
      'bluetooth-outline': bluetoothOutline,
      'cloud-upload-outline': cloudUploadOutline,
      'log-out-outline': logOutOutline,
      'shuffle-outline': shuffleOutline,
      'create-outline': createOutline,
      'trash-outline': trashOutline,
    });
  }

  async ngOnInit() {
    this.recargarUsuario();
    await this.initializeContextMonitoring();
    await this.cargarTodo();
  }

  async ionViewWillEnter() {
    this.recargarUsuario();
    await this.refreshConnectionStatus();
    await this.refreshBatteryStatus();
    await this.cargarTodo();
  }

  private recargarUsuario(): void {
    const rawUser = localStorage.getItem('user');
    const user = rawUser ? JSON.parse(rawUser) : null;
    if (user) {
      const profilePhoto = this.apiConfig.resolveAssetUrl(user.foto_perfil || user.foto);
      const coverPhoto = this.apiConfig.resolveAssetUrl(user.foto_portada || user.portada);
      this.usuario.set({
        ...user,
        foto_perfil: profilePhoto,
        foto: profilePhoto,
        foto_portada: coverPhoto,
        portada: coverPhoto,
      });
    } else {
      this.usuario.set(null);
    }
  }

  private estabaSinConexion = false;
  private reconnectPromptOpen = false;
  private networkListener?: PluginListenerHandle;

  private async initializeContextMonitoring(): Promise<void> {
    try {
      this.networkListener = await Network.addListener('networkStatusChange', (status) => {
        void this.handleConnectionChange(status.connected);
      });
    } catch (error) {
      console.error('Error observando el estado de red', error);
      await this.toast('No se pudo activar el monitoreo de red.', 'warning');
    }

    await this.refreshConnectionStatus();
    await this.refreshBatteryStatus();
  }

  private async refreshConnectionStatus(): Promise<void> {
    try {
      const status = await Network.getStatus();
      await this.handleConnectionChange(status.connected);
    } catch (error) {
      console.error('Error consultando el estado de red', error);
      await this.handleConnectionChange(false);
      await this.toast('No se pudo comprobar la conexión. Las entradas nuevas se guardarán localmente.', 'warning');
    }
  }

  async handleConnectionChange(connected: boolean): Promise<void> {
    const wasOffline = this.estabaSinConexion;
    this.isConnected.set(connected);

    if (!connected) {
      this.estabaSinConexion = true;
      return;
    }

    this.estabaSinConexion = false;
    if (!wasOffline || this.reconnectPromptOpen) return;

    await this.refreshBatteryStatus();
    await this.showReconnectRecommendation();
  }

  private async refreshBatteryStatus(): Promise<void> {
    try {
      let level: number | undefined;
      if (Capacitor.isNativePlatform()) {
        level = (await Device.getBatteryInfo()).batteryLevel;
      } else {
        const browserNavigator = navigator as Navigator & {
          getBattery?: () => Promise<{ level: number }>;
        };
        if (browserNavigator.getBattery) {
          level = (await browserNavigator.getBattery()).level;
        }
      }

      this.batteryLevel.set(
        typeof level === 'number' && Number.isFinite(level) && level >= 0 && level <= 1 ? level : null
      );
      if (this.isBatterySaver() && this.mode() === 'foto' && this.editingItem()?.type !== 'foto') {
        this.clearPendingPhoto();
        this.mode.set('diario');
      }
    } catch (error) {
      console.error('Error consultando el nivel de batería', error);
      this.batteryLevel.set(null);
    }
  }

  private async showReconnectRecommendation(): Promise<void> {
    this.reconnectPromptOpen = true;
    try {
      const drafts = await this.readPendingDiaryDrafts(this.userId());
      const hasDrafts = drafts.length > 0;
      const message = [
        hasDrafts ? `Tienes ${drafts.length} borrador(es) pendiente(s) para sincronizar.` : '',
        this.isBatterySaver()
          ? 'El modo ahorro está activo: puedes crear texto o registrar tu ánimo; las fotos están deshabilitadas.'
          : 'La batería permite crear una publicación completa, incluidas las fotos.',
      ].filter(Boolean).join('<br><br>');

      const alert = await this.alertController.create({
        cssClass: 'context-recommendation-modal',
        header: 'Conexión restablecida',
        subHeader: 'Elige cómo quieres continuar',
        message,
        buttons: [
          ...(hasDrafts
            ? [{
                text: 'Sincronizar borradores',
                cssClass: 'context-recommendation-modal__button context-recommendation-modal__button--sync',
                handler: () => {
                  void this.syncPendingDiaryDrafts();
                },
              }]
            : []),
          {
            text: this.isBatterySaver() ? 'Crear texto o ánimo' : 'Crear publicación',
            cssClass: 'context-recommendation-modal__button context-recommendation-modal__button--primary',
            handler: () => this.goToForm(this.isBatterySaver() ? 'diario' : this.mode()),
          },
          {
            text: 'Más tarde',
            role: 'cancel',
            cssClass: 'context-recommendation-modal__button context-recommendation-modal__button--cancel',
          },
        ],
      });
      await alert.present();
      await alert.onDidDismiss();
    } catch (error) {
      console.error('Error mostrando la recomendación de reconexión', error);
      await this.toast('La conexión regresó, pero no se pudo abrir la recomendación.', 'warning');
    } finally {
      this.reconnectPromptOpen = false;
    }
  }

  ngOnDestroy(): void {
    const listener = this.networkListener;
    this.networkListener = undefined;
    if (listener) {
      void listener.remove().catch((error) => console.error('Error retirando el listener de red', error));
    }
  }

  /** Vuelve a cargar diario, capturas y ánimos desde la base de datos. */
  private async cargarTodo(): Promise<void> {
    const userId = this.userId();
    if (!userId) return;

    try {
      const drafts = await this.readPendingDiaryDrafts(userId);
      if (!this.isConnected()) {
        this.entries.set(this.mergePendingDiaryEntries(this.entries(), drafts));
        return;
      }

      this.apiCache.clearFallback();
      const [entries, captures, moods] = await Promise.all([
        this.api.getDiary(userId),
        this.api.getCaptures(userId),
        this.api.getMoods(userId),
      ]);
      this.entries.set(this.mergePendingDiaryEntries(entries, drafts));
      this.captures.set(captures);
      this.moods.set(moods);
      const fallbackMessage = this.apiCache.fallbackMessage();
      if (fallbackMessage) {
        await this.toast(fallbackMessage, 'warning');
      }
    } catch (error) {
      console.error('Error cargando datos', error);
      await this.loadPendingDiaryEntries(userId);
      await this.toast('No se pudieron cargar tus datos. ¿Está encendido XAMPP?', 'danger');
    }
  }

  private pendingDiaryKey(userId: number | null): string | null {
    return userId ? `${PENDING_DIARY_KEY_PREFIX}${userId}` : null;
  }

  private async readPendingDiaryDrafts(userId: number | null): Promise<PendingDiaryDraft[]> {
    const key = this.pendingDiaryKey(userId);
    if (!key) return [];

    const { value } = await Preferences.get({ key });
    if (!value) return [];

    const drafts: unknown = JSON.parse(value);
    if (
      !Array.isArray(drafts) ||
      drafts.some((draft) =>
        !draft ||
        typeof draft.localId !== 'number' ||
        typeof draft.user_id !== 'number' ||
        typeof draft.title !== 'string' ||
        typeof draft.excerpt !== 'string' ||
        typeof draft.readTime !== 'string' ||
        typeof draft.date !== 'string'
      )
    ) {
      throw new Error('El almacenamiento local de borradores tiene un formato inválido.');
    }
    return drafts as PendingDiaryDraft[];
  }

  private async writePendingDiaryDrafts(userId: number, drafts: PendingDiaryDraft[]): Promise<void> {
    await Preferences.set({
      key: `${PENDING_DIARY_KEY_PREFIX}${userId}`,
      value: JSON.stringify(drafts),
    });
  }

  private mergePendingDiaryEntries(
    entries: DisplayDiaryEntry[],
    drafts: PendingDiaryDraft[]
  ): DisplayDiaryEntry[] {
    const pending = drafts.map((draft): DisplayDiaryEntry => ({
      id: -draft.localId,
      user_id: draft.user_id,
      title: draft.title,
      excerpt: draft.excerpt,
      readTime: draft.readTime,
      date: draft.date,
      pendingSync: true,
    }));
    return [...entries.filter((entry) => !entry.pendingSync), ...pending];
  }

  private async loadPendingDiaryEntries(userId: number): Promise<void> {
    try {
      const drafts = await this.readPendingDiaryDrafts(userId);
      this.entries.set(this.mergePendingDiaryEntries(this.entries(), drafts));
    } catch (error) {
      console.error('Error leyendo borradores locales', error);
      await this.toast('No se pudieron recuperar los borradores locales.', 'danger');
    }
  }

  private async saveDiaryDraftLocally(userId: number): Promise<void> {
    const drafts = await this.readPendingDiaryDrafts(userId);
    const draft: PendingDiaryDraft = {
      localId: Math.max(Date.now(), ...drafts.map((item) => item.localId + 1)),
      user_id: userId,
      title: this.diaryForm.title.trim(),
      excerpt: this.diaryForm.excerpt.trim(),
      readTime: this.diaryForm.readTime.trim() || this.autoReadTime(),
      date: new Date().toISOString(),
    };
    const updatedDrafts = [...drafts, draft];
    await this.writePendingDiaryDrafts(userId, updatedDrafts);
    this.entries.set(this.mergePendingDiaryEntries(this.entries(), [draft]));
    this.diaryForm = { title: '', excerpt: '', readTime: '' };
    await this.toast('Entrada guardada como borrador local; se sincronizará al recuperar la conexión.', 'warning');
  }

  async syncPendingDiaryDrafts(): Promise<void> {
    const userId = this.userId();
    if (!userId) {
      await this.toast('Inicia sesión para sincronizar tus borradores.', 'warning');
      return;
    }
    if (!this.isConnected()) {
      await this.toast('Sin conexión. Tus borradores siguen guardados en este dispositivo.', 'warning');
      return;
    }
    if (this.syncingDrafts()) return;

    this.syncingDrafts.set(true);
    try {
      let drafts: PendingDiaryDraft[];
      try {
        drafts = await this.readPendingDiaryDrafts(userId);
      } catch (error) {
        console.error('Error leyendo borradores para sincronizar', error);
        await this.toast('No se pudieron leer los borradores que deben sincronizarse.', 'danger');
        return;
      }
      if (!drafts.length) {
        await this.toast('No hay borradores pendientes.', 'dark');
        return;
      }

      let syncedCount = 0;
      let syncError: unknown = null;
      for (const draft of drafts) {
        if (!this.isConnected()) break;
        try {
          await this.api.addDiary({
            user_id: userId,
            title: draft.title,
            excerpt: draft.excerpt,
            readTime: draft.readTime,
          });
        } catch (error) {
          syncError = error;
          console.error('Error sincronizando un borrador', error);
          break;
        }

        const remainingDrafts = drafts.slice(syncedCount + 1);
        try {
          await this.writePendingDiaryDrafts(userId, remainingDrafts);
        } catch (error) {
          console.error('La entrada se publicó, pero no se pudo actualizar la cola local', error);
          await this.toast('Una entrada se publicó, pero no se pudo actualizar la cola local. Revisa antes de volver a sincronizar.', 'danger');
          return;
        }
        syncedCount++;
      }

      const remainingDrafts = drafts.slice(syncedCount);
      this.entries.set(this.mergePendingDiaryEntries(
        this.entries().filter((entry) => !entry.pendingSync),
        remainingDrafts
      ));

      if (syncedCount > 0 && this.isConnected()) {
        try {
          this.entries.set(this.mergePendingDiaryEntries(await this.api.getDiary(userId), remainingDrafts));
        } catch (error) {
          console.error('Los borradores se sincronizaron, pero no se pudo actualizar el diario', error);
        }
      }

      if (syncError || syncedCount < drafts.length) {
        await this.toast(
          syncedCount
            ? `Se sincronizaron ${syncedCount}; los restantes siguen guardados para reintentar.`
            : 'No se pudieron sincronizar los borradores. Siguen guardados localmente.',
          'warning'
        );
        return;
      }
      await this.toast(`Se sincronizaron ${syncedCount} borrador(es).`, 'success');
    } finally {
      this.syncingDrafts.set(false);
    }
  }

  private userId(): number | null {
    const id = Number(this.usuario()?.id);
    return id > 0 ? id : null;
  }

  toggleQuickNav(): void {
    this.quickNavExpanded.update((expanded) => !expanded);
  }

  toggleCardMenu(type: ComposerMode, id: number): void {
    const current = this.selectedMenu();
    this.selectedMenu.set(current?.type === type && current.id === id ? null : { type, id });
  }

  closeCardMenu(): void {
    this.selectedMenu.set(null);
  }

  openPreview(type: ComposerMode, item: DiaryEntry | SharedCapture | MoodEntry): void {
    let payload: any = { type, id: Number((item as any).id) };

    switch (type) {
      case 'diario':
        payload = {
          ...payload,
          title: (item as DiaryEntry).title,
          excerpt: (item as DiaryEntry).excerpt,
          date: (item as DiaryEntry).date,
          readTime: (item as DiaryEntry).readTime,
        };
        break;
      case 'foto':
        payload = {
          ...payload,
          caption: (item as SharedCapture).caption,
          location: (item as SharedCapture).location,
          imageUrl: (item as SharedCapture).imageUrl,
          date: (item as SharedCapture).date,
        };
        break;
      default:
        payload = {
          ...payload,
          name: (item as MoodEntry).name,
          vibe: (item as MoodEntry).vibe,
          energy: (item as MoodEntry).energy,
          music: (item as MoodEntry).music,
          date: (item as MoodEntry).date,
        };
    }

    this.previewItem.set(payload);
    this.closeCardMenu();
  }

  closePreview(): void {
    this.previewItem.set(null);
  }

  startEdit(type: ComposerMode, item: DiaryEntry | SharedCapture | MoodEntry): void {
    if (type === 'foto' && this.isBatterySaver()) {
      void this.toast('El modo ahorro deshabilita la edición y subida de fotos.', 'warning');
      return;
    }
    this.closeCardMenu();
    this.setMode(type);
    this.editingItem.set({ type, id: Number((item as any).id) });

    switch (type) {
      case 'diario':
        this.diaryForm = {
          title: (item as DiaryEntry).title ?? '',
          excerpt: (item as DiaryEntry).excerpt ?? '',
          readTime: (item as DiaryEntry).readTime ?? '',
        };
        break;
      case 'foto': {
        const location = (item as SharedCapture).location ?? '';
        this.captureCoordinates.set(this.parseCoordinates(location));
        this.captureForm = {
          caption: (item as SharedCapture).caption ?? '',
          location,
        };
        if ((item as SharedCapture).imageUrl) {
          this.pendingPhotoPreview.set((item as SharedCapture).imageUrl);
        }
        break;
      }
      default:
        this.moodForm = {
          name: (item as MoodEntry).name ?? '',
          vibe: (item as MoodEntry).vibe ?? '',
          energy: Number((item as MoodEntry).energy ?? 50),
          music: (item as MoodEntry).music ?? '',
        };
        break;
    }

    void this.content?.scrollToTop(300);
  }

  private clearEditingState(): void {
    this.editingItem.set(null);
    this.pendingPhoto.set(null);
    this.pendingPhotoPreview.set(null);
  }

  async deleteItem(type: ComposerMode, itemId: number): Promise<void> {
    const userId = this.userId();
    if (!userId) {
      await this.toast('Inicia sesión para eliminar.', 'warning');
      return;
    }
    if (!this.isConnected()) {
      await this.toast('Necesitas conexión para eliminar contenido sincronizado.', 'warning');
      return;
    }

    try {
      switch (type) {
        case 'diario':
          try {
            await this.api.deleteDiary(userId, itemId);
          } catch {
            this.entries.set(this.entries().filter((entry) => entry.id !== itemId));
          }
          this.entries.set(this.entries().filter((entry) => entry.id !== itemId));
          break;
        case 'foto':
          try {
            await this.api.deleteCapture(userId, itemId);
          } catch {
            this.captures.set(this.captures().filter((capture) => capture.id !== itemId));
          }
          this.captures.set(this.captures().filter((capture) => capture.id !== itemId));
          break;
        default:
          try {
            await this.api.deleteMood(userId, itemId);
          } catch {
            this.moods.set(this.moods().filter((mood) => mood.id !== itemId));
          }
          this.moods.set(this.moods().filter((mood) => mood.id !== itemId));
          break;
      }

      this.closeCardMenu();
      await this.toast('Se eliminó correctamente.', 'success');
    } catch (error) {
      console.error('Error eliminando item', error);
      await this.toast('No se pudo eliminar este contenido.', 'danger');
    }
  }

  private sortByDateDesc(a: string | null | undefined, b: string | null | undefined): number {
    const timeA = a ? new Date(a).getTime() : 0;
    const timeB = b ? new Date(b).getTime() : 0;
    return timeB - timeA;
  }

  // ===================== FOTO =====================
  async addPhoto(fileInput?: HTMLInputElement): Promise<void> {
    if (this.isBatterySaver()) {
      await this.toast('El modo ahorro deshabilita la cámara y la selección de fotos.', 'warning');
      return;
    }

    // En navegador usamos el selector de archivos; en el móvil, cámara/galería nativa.
    if (!Capacitor.isNativePlatform()) {
      fileInput?.click();
      return;
    }

    try {
      const photo = await Camera.getPhoto({
        resultType: CameraResultType.Uri,
        source: CameraSource.Prompt, // pregunta: cámara o galería
        quality: 80,
      });
      if (!photo.webPath) return;

      const blob = await (await fetch(photo.webPath)).blob();
      const ext = photo.format || 'jpeg';
      this.setPendingPhoto(new File([blob], `foto.${ext}`, { type: blob.type || `image/${ext}` }));
    } catch {
      
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (this.isBatterySaver()) {
      input.value = '';
      void this.toast('El modo ahorro deshabilita la selección de fotos.', 'warning');
      return;
    }
    const file = input.files?.[0];
    if (file) this.setPendingPhoto(file);
    input.value = ''; 
  }

  private setPendingPhoto(file: File): void {
    if (this.isBatterySaver()) {
      void this.toast('El modo ahorro deshabilita la carga de fotos.', 'warning');
      return;
    }
    if (!file.type.startsWith('image/')) {
      void this.toast('El archivo debe ser una imagen.', 'warning');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      void this.toast('La imagen supera los 5 MB permitidos.', 'warning');
      return;
    }
    this.clearPendingPhoto();
    this.pendingPhoto.set(file);
    this.pendingPhotoPreview.set(URL.createObjectURL(file));
  }

  clearPendingPhoto(): void {
    const preview = this.pendingPhotoPreview();
    if (preview) URL.revokeObjectURL(preview);
    this.pendingPhoto.set(null);
    this.pendingPhotoPreview.set(null);
  }

  async addLocation(): Promise<void> {
    if (this.gettingLocation()) return;

    this.gettingLocation.set(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const permission = await Geolocation.checkPermissions();
        if (permission.location !== 'granted') {
          const requested = await Geolocation.requestPermissions({ permissions: ['location'] });
          if (requested.location !== 'granted') {
            await this.toast('Se rechazó el permiso de ubicación. Puedes habilitarlo en los ajustes de la aplicación.', 'warning');
            return;
          }
        }
      }

      const position = Capacitor.isNativePlatform()
        ? await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
        : await this.getBrowserCurrentPosition();
      const { latitude, longitude } = position.coords;
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new Error('El dispositivo devolvió coordenadas inválidas.');
      }

      const coordinates = { latitude, longitude };
      this.captureCoordinates.set(coordinates);
      this.captureForm.location = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
      await this.toast('Ubicación agregada a tu foto.', 'success');
    } catch (error: unknown) {
      console.error('Error obteniendo ubicación', error);
      await this.toast(this.locationErrorMessage(error), 'danger');
    } finally {
      this.gettingLocation.set(false);
    }
  }

  clearLocation(): void {
    this.captureCoordinates.set(null);
    this.captureForm.location = '';
  }

  locationMapUrl(): string | null {
    const coordinates = this.captureCoordinates();
    return coordinates
      ? `https://www.google.com/maps/search/?api=1&query=${coordinates.latitude},${coordinates.longitude}`
      : null;
  }

  private getBrowserCurrentPosition(): Promise<GeolocationPosition> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new Error('Este navegador no permite acceder a la ubicación.'));
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      });
    });
  }

  private parseCoordinates(location: string): LocationCoordinates | null {
    const match = location.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) return null;

    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    return Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
      ? { latitude, longitude }
      : null;
  }

  private locationErrorMessage(error: unknown): string {
    const details =
      typeof error === 'object' && error !== null
        ? (error as { code?: unknown; message?: unknown })
        : {};
    const code = String(details.code ?? '').toLowerCase();
    const message = String(details.message ?? '').toLowerCase();

    if (code.includes('0003') || code === '1' || message.includes('permission') || message.includes('denied')) {
      return 'No se concedió el permiso de ubicación. Revisa los permisos de la aplicación o del navegador.';
    }
    if (code.includes('0007') || code.includes('0009') || message.includes('location services')) {
      return 'Activa los servicios de ubicación de tu dispositivo e inténtalo de nuevo.';
    }
    if (code.includes('0010') || message.includes('timeout')) {
      return 'No se pudo obtener tu ubicación a tiempo. Inténtalo de nuevo en un lugar con mejor señal.';
    }
    if (code.includes('0008')) {
      return 'El acceso a la ubicación está restringido en este dispositivo.';
    }
    return 'No se pudo obtener la ubicación. Comprueba los permisos y que el GPS esté disponible.';
  }

  // ===================== FORMULARIO =====================
  setMode(mode: ComposerMode): void {
    if (mode === 'foto' && this.isBatterySaver()) {
      void this.toast('Con menos de 20% de batería, puedes publicar texto o registrar tu ánimo.', 'warning');
      return;
    }
    this.mode.set(mode);
  }

  /** Cambia de pestaña y sube hasta el formulario (lo usan los botones de la barra y las tarjetas vacías). */
  goToForm(mode: ComposerMode): void {
    this.setMode(mode);
    void this.content?.scrollToTop(300);
  }

  autoReadTime(): string {
    const words = this.diaryForm.excerpt.split(/\s+/).filter(Boolean).length;
    return `${Math.max(1, Math.ceil(words / 180))} min`;
  }

  canPublish(): boolean {
    switch (this.mode()) {
      case 'diario':
        return !!this.diaryForm.title.trim() && !!this.diaryForm.excerpt.trim();
      case 'foto':
        return !this.isBatterySaver() && (!!this.pendingPhoto() || !!this.editingItem()?.id);
      default:
        return !!this.moodForm.name.trim();
    }
  }

  publishLabel(): string {
    if (this.editingItem()) {
      return 'Guardar cambios';
    }

    switch (this.mode()) {
      case 'diario':
        return 'Publicar historia';
      case 'foto':
        return 'Compartir foto';
      default:
        return 'Guardar ánimo';
    }
  }

  /**
   * diario -> POST diary.php    (user_id, title, excerpt, read_time)
   * foto   -> POST captures.php (user_id, image -> /uploads, link en image_url, caption, location)
   * animo  -> POST moods.php    (user_id, name, vibe, energy, music)
   */
  async publish(): Promise<void> {
    const userId = this.userId();
    if (!userId) {
      await this.toast('Inicia sesión para publicar.', 'warning');
      return;
    }
    if (!this.canPublish()) {
      const faltante: Record<ComposerMode, string> = {
        diario: 'Escribe un título y tu historia.',
        foto: 'Elige una imagen para compartir.',
        animo: 'Dinos cómo te sientes.',
      };
      await this.toast(faltante[this.mode() as ComposerMode], 'warning');
      return;
    }
    if (this.publishing()) return;

    const editing = this.editingItem();
    if (!this.isConnected()) {
      if (this.mode() === 'diario' && !editing) {
        this.publishing.set(true);
        try {
          await this.saveDiaryDraftLocally(userId);
        } catch (error) {
          console.error('Error guardando el borrador local', error);
          await this.toast('No se pudo guardar el borrador en este dispositivo.', 'danger');
        } finally {
          this.publishing.set(false);
        }
      } else {
        await this.toast('Sin conexión: solo puedes guardar una nueva entrada de diario como borrador local.', 'warning');
      }
      return;
    }
    if (this.mode() === 'foto' && this.isBatterySaver()) {
      await this.toast('El modo ahorro deshabilita la publicación de fotos.', 'warning');
      return;
    }

    const publishingStartedAt = Date.now();
    this.publishing.set(true);
    try {
      switch (this.mode()) {
        case 'diario': {
          if (editing?.type === 'diario') {
            await this.api.updateDiary({
              id: editing.id,
              user_id: userId,
              title: this.diaryForm.title.trim(),
              excerpt: this.diaryForm.excerpt.trim(),
              readTime: this.diaryForm.readTime.trim() || this.autoReadTime(),
            });
            this.entries.set(await this.api.getDiary(userId));
            await this.toast('Tu historia se actualizó.', 'success');
          } else {
            await this.api.addDiary({
              user_id: userId,
              title: this.diaryForm.title.trim(),
              excerpt: this.diaryForm.excerpt.trim(),
              readTime: this.diaryForm.readTime.trim() || this.autoReadTime(),
            });
            this.entries.set(await this.api.getDiary(userId));
            await this.toast('Tu historia se ha guardado en el diario.', 'success');
          }
          this.diaryForm = { title: '', excerpt: '', readTime: '' };
          this.clearEditingState();
          break;
        }
        case 'foto': {
          if (editing?.type === 'foto') {
            await this.api.updateCapture({
              id: editing.id,
              user_id: userId,
              image: this.pendingPhoto() ?? undefined,
              caption: this.captureForm.caption.trim(),
              location: this.captureForm.location.trim(),
            });
            this.captures.set(await this.api.getCaptures(userId));
            await this.toast('Tu foto se actualizó.', 'success');
          } else {
            await this.api.addCapture({
              user_id: userId,
              image: this.pendingPhoto()!,
              caption: this.captureForm.caption.trim(),
              location: this.captureForm.location.trim(),
            });
            this.captures.set(await this.api.getCaptures(userId));
            await this.toast('Tu foto se ha compartido.', 'success');
          }
          this.clearPendingPhoto();
          this.captureForm = { caption: '', location: '' };
          this.captureCoordinates.set(null);
          this.clearEditingState();
          break;
        }
        case 'animo': {
          if (editing?.type === 'animo') {
            await this.api.updateMood({
              id: editing.id,
              user_id: userId,
              name: this.moodForm.name.trim(),
              vibe: this.moodForm.vibe.trim(),
              energy: Number(this.moodForm.energy),
              music: this.moodForm.music.trim(),
            });
            this.moods.set(await this.api.getMoods(userId));
            await this.toast('Estado de ánimo actualizado.', 'success');
          } else {
            await this.api.addMood({
              user_id: userId,
              name: this.moodForm.name.trim(),
              vibe: this.moodForm.vibe.trim(),
              energy: Number(this.moodForm.energy),
              music: this.moodForm.music.trim(),
            });
            this.moods.set(await this.api.getMoods(userId));
            await this.toast('Estado de ánimo guardado.', 'success');
          }
          this.moodForm = { name: '', vibe: '', energy: 50, music: '' };
          this.clearEditingState();
          break;
        }
      }
    } catch (error: any) {
      console.error('Error al publicar', error);
      await this.toast(error?.response?.data?.message || 'No se pudo guardar. Intenta de nuevo.', 'danger');
    } finally {
      const elapsed = Date.now() - publishingStartedAt;
      if (elapsed < 3000) {
        await new Promise((resolve) => setTimeout(resolve, 3000 - elapsed));
      }
      this.publishing.set(false);
    }
  }

  // ===================== VARIOS =====================
  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  openProfile(): void {
    this.closeMenu();
    this.router.navigate(['/tabs', 'tab1']);
  }

  goToStats(): void {
    this.closeMenu();
    this.router.navigate(['/graficas']);
  }

  goToDataSource(): void {
    this.closeMenu();
    this.router.navigate(['/tabs', 'data-source']);
  }

  goToBluetooth(): void {
    this.closeMenu();
    this.router.navigate(['/tabs', 'bluetooth']);
  }

  syncDraftsFromMenu(): void {
    this.closeMenu();
    void this.syncPendingDiaryDrafts();
  }

  logout(): void {
    localStorage.removeItem('user');
    localStorage.removeItem('coverPhoto');
    this.closeMenu();
    this.router.navigate(['/login']);
  }

  openQuickPanel(panel: Exclude<QuickPanelMode, 'none'>): void {
    this.quickPanel.update((current) => (current === panel ? 'none' : panel));
  }

  closeQuickPanel(): void {
    this.quickPanel.set('none');
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.searchFilter.set('all');
  }

  nextMemory(): void {
    const total = this.pastMemories().length;
    if (total <= 1) return;
    this.featuredMemoryIndex.update((index) => (index + 1) % total);
  }

  typeLabel(type: ComposerMode): string {
    switch (type) {
      case 'diario':
        return 'Diario';
      case 'foto':
        return 'Foto';
      default:
        return 'Ánimo';
    }
  }

  private normalizeText(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  private localDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private async toast(message: string, color: string): Promise<void> {
    const toast = await this.toastController.create({
      message,
      duration: 2000,
      position: 'bottom',
      color,
    });
    await toast.present();
  }
}
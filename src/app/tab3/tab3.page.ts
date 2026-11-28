import { Component, signal } from '@angular/core';
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonCol, IonContent, IonGrid, IonHeader, IonRow, IonTitle, IonToolbar } from '@ionic/angular';
import { Motion } from '@capacitor/motion';
import type { PluginListenerHandle } from '@capacitor/core';

type AxisValues = { x: number | null; y: number | null; z: number | null };
type AngleValues = { alpha: number | null; beta: number | null; gamma: number | null };

@Component({
  selector: 'app-tab3',
  templateUrl: 'tab3.page.html',
  styleUrls: ['tab3.page.scss'],
  imports: [IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonCol, IonContent, IonGrid, IonHeader, IonRow, IonTitle, IonToolbar],
})
export class Tab3Page {
  readonly acceleration = signal<AxisValues>({ x: null, y: null, z: null });
  readonly orientation = signal<AngleValues>({ alpha: null, beta: null, gamma: null });
  readonly isListening = signal(false);
  readonly isStarting = signal(false);
  readonly shakeDetected = signal(false);
  readonly statusMessage = signal('Presiona “Iniciar sensor” para comenzar a leer el movimiento.');
  readonly errorMessage = signal<string | null>(null);

  private listeners: PluginListenerHandle[] = [];
  private startRequestId = 0;
  private shakeTimeout?: ReturnType<typeof setTimeout>;

  async startListening(): Promise<void> {
    if (this.isListening() || this.isStarting()) {
      return;
    }

    const requestId = ++this.startRequestId;
    this.isStarting.set(true);
    this.errorMessage.set(null);

    try {
      const permissionGranted = await this.requestMotionPermissions();
      if (requestId !== this.startRequestId) {
        return;
      }
      if (!permissionGranted) {
        this.statusMessage.set('Se necesita permiso para leer el movimiento del dispositivo.');
        return;
      }

      const accelerationListener = await Motion.addListener('accel', (event) => {
        const values = event.acceleration;
        this.acceleration.set({ x: values.x, y: values.y, z: values.z });
        this.updateShakeState(values.x, values.y, values.z);
      });
      if (requestId !== this.startRequestId) {
        await accelerationListener.remove();
        return;
      }
      this.listeners.push(accelerationListener);

      const orientationListener = await Motion.addListener('orientation', (event) => {
        this.orientation.set({ alpha: event.alpha, beta: event.beta, gamma: event.gamma });
      });
      if (requestId !== this.startRequestId) {
        await orientationListener.remove();
        return;
      }
      this.listeners.push(orientationListener);

      this.isListening.set(true);
      this.statusMessage.set('Sensor activo. Inclina o mueve el dispositivo para ver los cambios.');
    } catch (error) {
      this.errorMessage.set(this.getErrorMessage(error));
      this.statusMessage.set('No se pudo iniciar el sensor de movimiento.');
      try {
        await this.removeListeners();
      } catch (cleanupError) {
        this.errorMessage.set(`${this.errorMessage()} ${this.getErrorMessage(cleanupError)}`);
      }
    } finally {
      if (requestId === this.startRequestId) {
        this.isStarting.set(false);
      }
    }
  }

  async stopListening(): Promise<void> {
    ++this.startRequestId;
    this.isStarting.set(false);
    this.isListening.set(false);
    this.clearShakeState();

    try {
      await this.removeListeners();
      this.statusMessage.set('Sensor detenido.');
    } catch (error) {
      this.errorMessage.set(this.getErrorMessage(error));
      this.statusMessage.set('No se pudieron detener todos los lectores del sensor.');
    }
  }

  ionViewWillLeave(): void {
    void this.stopListening();
  }

  formatValue(value: number | null): string {
    return value === null || !Number.isFinite(value) ? '--' : value.toFixed(2);
  }

  private async requestMotionPermissions(): Promise<boolean> {
    const motionEvent = window.DeviceMotionEvent as (typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    }) | undefined;
    const orientationEvent = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    }) | undefined;

    if (motionEvent && typeof motionEvent.requestPermission === 'function') {
      const permission = await motionEvent.requestPermission();
      if (permission !== 'granted') {
        return false;
      }
    }

    if (orientationEvent && typeof orientationEvent.requestPermission === 'function') {
      const permission = await orientationEvent.requestPermission();
      if (permission !== 'granted') {
        return false;
      }
    }

    return true;
  }

  private updateShakeState(x: number, y: number, z: number): void {
    if (Math.hypot(x, y, z) < 20) {
      return;
    }

    this.shakeDetected.set(true);
    if (this.shakeTimeout) {
      clearTimeout(this.shakeTimeout);
    }
    this.shakeTimeout = setTimeout(() => this.shakeDetected.set(false), 1200);
  }

  private clearShakeState(): void {
    if (this.shakeTimeout) {
      clearTimeout(this.shakeTimeout);
      this.shakeTimeout = undefined;
    }
    this.shakeDetected.set(false);
  }

  private async removeListeners(): Promise<void> {
    const listeners = this.listeners.splice(0);
    await Promise.all(listeners.map((listener) => listener.remove()));
  }

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

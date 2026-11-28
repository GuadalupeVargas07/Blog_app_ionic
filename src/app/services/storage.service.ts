import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

@Injectable({
  providedIn: 'root'
})
export class StorageService {

  constructor() { }

  // Guardar un dato (clave-valor)
  async set<T>(key: string, value: T): Promise<void> {
    await Preferences.set({
      key: key,
      value: JSON.stringify(value), // Convertimos a string para soportar objetos y arrays
    });
  }

  // Obtener un dato por su clave
  async get<T = unknown>(key: string): Promise<T | null> {
    const { value } = await Preferences.get({ key: key });
    if (!value) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }

  // Eliminar un dato específico
  async remove(key: string): Promise<void> {
    await Preferences.remove({ key: key });
  }

  // Limpiar todo el almacenamiento
  async clear(): Promise<void> {
    await Preferences.clear();
  }
}

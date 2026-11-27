// Copiá este archivo como environment.ts y environment.prod.ts
// y completá con los valores de tu proyecto Firebase (y Supabase si usás subida de fotos)

export const environment = {
  production: false,
  firebase: {
    apiKey: 'TU_API_KEY',
    authDomain: 'TU_PROYECTO.firebaseapp.com',
    projectId: 'TU_PROYECTO',
    storageBucket: 'TU_PROYECTO.firebasestorage.app',
    messagingSenderId: 'TU_SENDER_ID',
    appId: '1:TU_PROYECTO:web:TU_APP_ID',
  },
  supabase: {
    url: '',
    anonKey: '',
  },
};

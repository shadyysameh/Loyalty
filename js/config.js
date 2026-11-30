// =============================================================
//  Fill these in after creating your free Supabase project.
//  (Supabase -> Project Settings -> API / Data API)
//  The "anon public" key is meant to be public: it's safe here.
//  NEVER put the "service_role" / secret key in this file.
// =============================================================
export const SUPABASE_URL = 'https://fmqhzqerrlkntepvgtuj.supabase.co/rest/v1/';        // e.g. 'https://abcdxyz.supabase.co'
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtcWh6cWVycmxrbnRlcHZndHVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzA5MTQsImV4cCI6MjExMTY0NjkxNH0.KmoBniRhldb1mJFOqqYzDHx5mfI5UTcTJF8AfpHsDss';   // the long "anon public" / "publishable" key
export const OWNER_EMAIL = 'shadysameh701@gmail.com';         // the email of the owner user you create in Supabase

// Clinic details shown on the customer pages
export const CLINIC = {
  name: 'Dr. Shady Sameh',
  tagline: 'The GIT Doctor',
  phone: '+20 109 065 5374',
  whatsapp: '201090655374',
  address: 'New Cairo, Egypt',
  hours: 'Sat – Thu · 5 – 10 PM',
};

// While SUPABASE_URL is empty the site runs in DEMO MODE: sample data stored only in this browser.
export const DEMO = !SUPABASE_URL;

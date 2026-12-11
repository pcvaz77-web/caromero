const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');

test('uma foto do perfil alimenta a escolha de tutor sem exigir cadastro prévio como tutor', () => {
  const migration = read('supabase/migrations/275_global_profile_photo_for_tutoring.sql');
  const profile = read('student-edit-improvements.js');
  const choice = read('escolha-tutor.js');
  assert.match(migration,/alter table public\.profiles add column if not exists avatar_path text/i);
  assert.match(migration,/coalesce\(p\.avatar_path,t\.photo_path\)/);
  assert.match(migration,/p\.avatar_path is not null then 'profile-photos'/);
  assert.match(profile,/getUserMedia\(/);
  assert.match(profile,/type="file" accept="image\/\*"/);
  assert.match(profile,/\.update\(\{avatar_path:path\}\)/);
  assert.match(choice,/tutor\.photo_bucket==='profile-photos'/);
});

test('cada pessoa só envia ou remove arquivos da própria pasta', () => {
  const migration = read('supabase/migrations/275_global_profile_photo_for_tutoring.sql');
  assert.match(migration,/profile_photos_insert_own[\s\S]*?storage\.foldername\(name\)\)\[1\]=auth\.uid\(\)::text/);
  assert.match(migration,/profile_photos_delete_own[\s\S]*?storage\.foldername\(name\)\)\[1\]=auth\.uid\(\)::text/);
  assert.match(migration,/profiles_avatar_path_own_user/);
});

import fs from 'fs';
import path from 'path';
import { logoByTeam, getLocalTeamLogo, resolvePreferredTeamLogo } from './teamLogos';

test('bundled crest mappings point to actual files, including Faworyt filename casing and spaces', () => {
  expect(getLocalTeamLogo('Fc Faworyt')).toBe('/fc faworyt.png');
  Object.values(logoByTeam).forEach(url => {
    expect(fs.existsSync(path.join(process.cwd(), 'public', url))).toBe(true);
  });
});

test('uses the same normalized local fallback for league and game views', () => {
  expect(getLocalTeamLogo('  FC  FAWORYT ')).toBe('/fc faworyt.png');
  expect(getLocalTeamLogo('Al Mar Wolomin')).toBe('/almar wolomin.png');
  expect(getLocalTeamLogo('Sami Swoi FC')).toBe('/team-logos/sami-swoi-fc.png');
  expect(getLocalTeamLogo('Unknown')).toBe('');
  expect(resolvePreferredTeamLogo('FC Faworyt', null)).toBe('/fc faworyt.png');
  expect(resolvePreferredTeamLogo('FC Faworyt', 'https://example.supabase.co/storage/v1/object/public/old.png')).toBe('/fc faworyt.png');
  expect(resolvePreferredTeamLogo('FC Faworyt', 'https://club.example/new.png')).toBe('https://club.example/new.png');
});

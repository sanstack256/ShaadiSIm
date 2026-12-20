import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  CHARACTER_EXPRESSIONS,
  CHARACTER_LIST,
  CharacterFigure,
  resolveCharacterAsset,
} from '../characters';
import { expressionFromAppState } from '../domain/types';

describe('Character asset architecture', () => {
  it('supports all eight required wedding characters and three expressions each', () => {
    const ids = CHARACTER_LIST.map((character) => character.id);
    expect(ids).toEqual([
      'meera',
      'kamla-dadi',
      'balbir-uncle',
      'prakash-uncle',
      'late-sharmas',
      'farah',
      'chintu',
      'gupta-ji',
    ]);
    expect(CHARACTER_EXPRESSIONS).toEqual(['neutral', 'worried', 'happy']);
  });

  it('maps application feedback states to character expressions', () => {
    expect(expressionFromAppState('idle')).toBe('neutral');
    expect(expressionFromAppState('warning')).toBe('worried');
    expect(expressionFromAppState('success')).toBe('happy');
  });

  it('prefers transparent WebP over PNG when resolving supplied assets and ignores composite sheets', () => {
    const mockMap = {
      '../assets/characters/meera/happy.webp': '/assets/meera-happy.webp',
      '../assets/characters/meera/happy.png': '/assets/meera-happy.png',
      '../assets/characters/kamla-dadi/worried.png': '/assets/dadi-worried.png',
      '../assets/characters/meera/composite-sheet.png': '/assets/composite.png',
    };

    const meeraHappy = resolveCharacterAsset('meera', 'happy', mockMap);
    expect(meeraHappy.available).toBe(true);
    expect(meeraHappy.format).toBe('webp');
    expect(meeraHappy.src).toBe('/assets/meera-happy.webp');

    const dadiWorried = resolveCharacterAsset('kamla-dadi', 'worried', mockMap);
    expect(dadiWorried.available).toBe(true);
    expect(dadiWorried.format).toBe('png');

    const meeraNeutral = resolveCharacterAsset('meera', 'neutral', mockMap);
    expect(meeraNeutral.available).toBe(false);
    expect(meeraNeutral.src).toBeNull();
  });

  it('renders graceful missing-asset fallback when an illustration file is unavailable', () => {
    render(
      <CharacterFigure
        characterId="prakash-uncle"
        expression="worried"
        size="lg"
        assetOverride={{
          src: null,
          format: null,
          available: false,
          expectedPath: 'src/assets/characters/prakash-uncle/worried.webp',
        }}
      />,
    );

    const imgFallback = screen.getByRole('img', {
      name: /Prakash Uncle/i,
    });
    expect(imgFallback).toBeInTheDocument();
    expect(screen.getByText('Worried')).toBeInTheDocument();
  });

  it('resolves supplied optimized WebP illustrations for all eight characters and all three expressions', () => {
    for (const character of CHARACTER_LIST) {
      for (const expression of CHARACTER_EXPRESSIONS) {
        const asset = resolveCharacterAsset(character.id, expression);
        expect(asset.available).toBe(true);
        expect(asset.format).toBe('webp');
        expect(asset.src).toBeTruthy();
      }
    }
  });

  it('renders supplied image assets and falls back gracefully if image loading fails', () => {
    render(
      <CharacterFigure
        characterId="farah"
        expression="happy"
        size="md"
        alt="Farah smiling in the wheelchair lane"
        assetOverride={{
          src: '/mock/farah-happy.webp',
          format: 'webp',
          available: true,
          expectedPath: 'src/assets/characters/farah/happy.webp',
        }}
      />,
    );

    const img = screen.getByRole('img', {
      name: 'Farah smiling in the wheelchair lane',
    });
    expect(img.tagName).toBe('IMG');
    expect(img).toHaveAttribute('src', '/mock/farah-happy.webp');

    fireEvent.error(img);
    expect(screen.getByText('Farah')).toBeInTheDocument();
    expect(screen.getByText('Happy')).toBeInTheDocument();
  });
});

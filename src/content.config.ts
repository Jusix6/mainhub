import { defineCollection, reference } from 'astro:content';
import { z } from 'astro/zod';
import { file, glob } from 'astro/loaders';
import { CATEGORY_SLUGS } from './data/categories';
import { STATUS_SLUGS } from './data/statuses';
import { LINK_TYPE_SLUGS } from './data/linkTypes';
import { EVENT_TYPE_SLUGS } from './data/eventTypes';

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      tagline: z.string().max(80),
      category: z.enum(CATEGORY_SLUGS),
      status: z.enum(STATUS_SLUGS),
      date: z.coerce.date(),
      updated: z.coerce.date().optional(),
      featured: z.boolean().default(false),
      cover: image(),
      gallery: z.array(image()).default([]),
      platforms: z.array(z.string()).default([]),
      tech: z.array(z.string()).default([]),
      tags: z.array(z.string()).default([]),
      links: z
        .array(
          z.object({
            type: z.enum(LINK_TYPE_SLUGS),
            url: z.url(),
            label: z.string().optional(),
          }),
        )
        .default([]),
    }),
});

const updates = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/updates' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      date: z.coerce.date(),
      type: z.enum(['devlog', 'release', 'news']).default('devlog'),
      project: reference('projects').optional(),
      cover: image().optional(),
      /** Drafts are visible in `astro dev` only and never built for production. */
      draft: z.boolean().default(false),
    }),
});

/** Upcoming streams, videos, posts and releases. One YAML file, one list. */
const schedule = defineCollection({
  loader: file('./src/content/schedule.yaml'),
  schema: z
    .object({
      id: z.string().regex(/^[a-z0-9-]+$/, 'id: lowercase letters, digits and dashes only'),
      title: z.string().min(1),
      start: z.coerce.date(),
      end: z.coerce.date().optional(),
      type: z.enum(EVENT_TYPE_SLUGS),
      platform: z.enum(LINK_TYPE_SLUGS).optional(),
      url: z.url().optional(),
      project: reference('projects').optional(),
      note: z.string().max(200).optional(),
      tentative: z.boolean().default(false),
      /** Drafts are visible in `astro dev` only. */
      draft: z.boolean().default(false),
    })
    .refine((e) => !e.end || e.end > e.start, { message: 'end must be after start', path: ['end'] }),
});

/** Legal pages (privacy policies, terms) per app. Served under /privacy/<slug>. */
const legal = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/legal' }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().max(200),
    /** The app this document belongs to; shown as a link on the project page. */
    project: reference('projects').optional(),
    updated: z.coerce.date(),
    /** Languages contained, in document order. Used for the jump links at the top. */
    languages: z.array(z.object({ code: z.string(), label: z.string(), anchor: z.string() })).default([]),
  }),
});

/**
 * Records on /music: one .md per single or album, written by `npm run music` and then
 * edited by hand. Duration and waveform come from src/data/music.json (generated).
 */
const records = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/records' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      kind: z.enum(['single', 'ep', 'album', 'soundtrack']).default('single'),
      date: z.coerce.date(),
      cover: image(),
      /** Optional link to the project page about it. */
      project: reference('projects').optional(),
      tracks: z
        .array(
          z.object({
            title: z.string().min(1),
            /** Path below src/assets/music/, e.g. beat01/01.mp3 */
            audio: z.string().regex(/^[a-z0-9-]+\/\d{2}\.mp3$/, 'audio: <slug>/<nn>.mp3 (made by npm run music)'),
            bpm: z.number().int().min(30).max(300).optional(),
            key: z.string().max(20).optional(),
            /** Which side of the vinyl. Left out: the tracks are split into two sides of about the same length. */
            side: z.enum(['A', 'B']).optional(),
          }),
        )
        .min(1),
      /** Drafts are visible in `astro dev` only. */
      draft: z.boolean().default(false),
    }),
});

export const collections = { projects, updates, schedule, legal, records };

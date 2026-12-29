import { auditAdministratorAction } from '../middleware/auditAdministratorAction.js';
import { Router } from 'express';
import { z } from 'zod';

import { countArticlesByStatus, findArticle, listArticles, saveDraft, updateArticle } from '../services/wellnessStore.js';

import {
  requireAuth,
  requireRoles,
} from '../middleware/authMiddleware.js';

import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

router.use(requireAuth);
router.use(csrfProtection);
router.use(auditAdministratorAction('wellness.editorial'));

const categories = [
  'nutrition',
  'exercise',
  'sleep',
  'mental-wellbeing',
  'preventive-care',
  'general',
];

const contentFields = [
  'title',
  'summary',
  'body',
  'category',
  'sourceTitle',
  'sourceUrl',
];

function safeSourceUrl(value) {
  if (value === '') return true;

  try {
    const url = new URL(value);

    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

const contentShape = {
  title: z.string().trim().min(5).max(160),
  summary: z.string().trim().min(20).max(500),
  body: z.string().trim().min(100).max(20000),
  category: z.enum(categories),
  sourceTitle: z.string().trim().max(200).default(''),
  sourceUrl: z.string()
    .trim()
    .max(2000)
    .refine(safeSourceUrl, 'Use a valid HTTPS reference URL.')
    .default(''),
};

const createSchema = z.object({
  ...contentShape,
  creationKey: z.string().uuid(),
}).strict();

const updateSchema = z.object({
  ...contentShape,
  version: z.number().int().min(1),
  status: z.enum(['draft', 'published']),
  reviewConfirmed: z.boolean(),
}).strict().superRefine((input, context) => {
  if (input.status !== 'published') return;

  if (!input.reviewConfirmed) {
    context.addIssue({
      code: 'custom',
      path: ['reviewConfirmed'],
      message: 'Confirm the editorial review before publishing.',
    });
  }

  if (input.sourceTitle.length < 3 || !input.sourceUrl) {
    context.addIssue({
      code: 'custom',
      path: ['sourceUrl'],
      message: 'Published articles need a reference title and HTTPS URL.',
    });
  }
});

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new AppError('Invalid request parameters.', 400);
  }

  return result.data;
}

function articleId(value) {
  return parse(
    z.string().regex(/^[a-f0-9]{24}$/i),
    value,
  );
}

function publicArticle(record, detailed = false) {
  return {
    id: String(record._id),
    title: record.title,
    summary: record.summary,
    category: record.category,
    status: record.status,
    version: record.version,
    editorialReviewedAt: record.editorialReviewedAt,
    publishedAt: record.publishedAt,
    editionDate: record.editionDate,
    updatedAt: record.updatedAt,
    ...(detailed
      ? {
          body: record.body,
          sourceTitle: record.sourceTitle,
          sourceUrl: record.sourceUrl,
        }
      : {}),
  };
}

router.get('/', async (req, res) => {
  const query = parse(
    z.object({
      scope: z.enum(['reader', 'admin']).default('reader'),
      category: z.enum(['all', ...categories]).default('all'),
      status: z.enum(['all', 'draft', 'published']).default('all'),
      q: z.string().trim().max(80).default(''),
      page: z.string().regex(/^[1-9]\d*$/).default('1'),
    }).strict(),
    req.query,
  );

  if (
    query.scope === 'admin' &&
    !req.user.roles.includes('admin')
  ) {
    throw new AppError('Administrator access is required.', 403);
  }

  const page = Number(query.page);

  if (!Number.isSafeInteger(page) || page > 100000) {
    throw new AppError('Invalid page.', 400);
  }

  const limit = 12;
  const isAdmin = query.scope === 'admin';
  const [{ records, total }, counts] = await Promise.all([
    listArticles({
      status: isAdmin ? query.status === 'all' ? undefined : query.status : 'published',
      category: query.category === 'all' ? undefined : query.category,
      search: query.q,
      page,
      limit,
      orderByPublication: !isAdmin,
    }),
    isAdmin ? countArticlesByStatus() : null,
  ]);

  return res.json({
    success: true,
    data: {
      articles: records.map((record) => publicArticle(record)),
      ...(counts && { counts }),
      pagination: {
        page,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
});

router.get('/:articleId', async (req, res) => {
  const query = parse(
    z.object({
      scope: z.enum(['reader', 'admin']).default('reader'),
    }).strict(),
    req.query,
  );

  if (
    query.scope === 'admin' &&
    !req.user.roles.includes('admin')
  ) {
    throw new AppError('Administrator access is required.', 403);
  }

  const record = await findArticle(articleId(req.params.articleId), query.scope === 'reader');

  if (!record) throw new AppError('Article not found.', 404);

  return res.json({
    success: true,
    data: { article: publicArticle(record, true) },
  });
});

router.post(
  '/',
  requireRoles('admin'),
  validateRequest(createSchema),
  async (req, res) => {
    const input = req.validatedBody;

    const record = await saveDraft(input, req.user._id);

    // A retry must not silently create a second draft or replace content.
    if (!contentFields.every((field) => record[field] === input[field])) {
      throw new AppError(
        'This creation request already exists with different content. Check the article list.',
        409,
      );
    }

    return res.json({
      success: true,
      data: { article: publicArticle(record, true) },
    });
  },
);

router.put(
  '/:articleId',
  requireRoles('admin'),
  validateRequest(updateSchema),
  async (req, res) => {
    const input = req.validatedBody;
    const id = articleId(req.params.articleId);

    const content = Object.fromEntries(contentFields.map(field => [field, input[field]]));
    const updated = await updateArticle(id, { ...content, status: input.status, version: input.version }, req.user._id);

    if (!updated) {
      throw new AppError(
        'This article changed. Reload its latest version before saving.',
        409,
      );
    }

    return res.json({
      success: true,
      data: { article: publicArticle(updated, true) },
    });
  },
);

export default router;

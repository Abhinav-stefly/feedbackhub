// Adds clearly-labelled SAMPLE data (a demo team, project and ~14 feedback items) so you have
// something realistic to look at and to screenshot.
//   Local:    npm run db:seed -w @feedbackhub/api
//   Remote:   set DATABASE_URL to the remote database, then run with CONFIRM_SEED=yes
import { createHash, randomBytes } from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { generatePublicKey } from '../src/modules/projects/project.service.js';

const DEMO_EMAIL = 'demo@feedbackhub.example';
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

// Refuse to touch a remote database unless you said so on purpose.
const host = new URL(env.DATABASE_URL).hostname;
if (host !== 'localhost' && host !== '127.0.0.1' && process.env.CONFIRM_SEED !== 'yes') {
  console.error(`This would add sample data to the REMOTE database "${host}".`);
  console.error('If that is what you want, run it again with CONFIRM_SEED=yes');
  process.exit(1);
}

type Item = {
  title: string;
  description: string;
  type: 'BUG' | 'FEATURE' | 'OTHER';
  status: 'UNDER_REVIEW' | 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'DECLINED';
  isPublic: boolean;
  votes: number;
  ageDays: number;
  comment?: string;
  update?: string;
};

const ITEMS: Item[] = [
  {
    title: 'Dark mode',
    description: 'A dark theme would be much easier on the eyes when I work late at night.',
    type: 'FEATURE',
    status: 'PLANNED',
    isPublic: true,
    votes: 24,
    ageDays: 19,
    comment: 'Design is approved. Needs a colour audit first.',
    update: 'Design is finished; we start building next sprint.',
  },
  {
    title: 'Export data to CSV',
    description: 'Let me export everything to a CSV file so I can build reports in a spreadsheet.',
    type: 'FEATURE',
    status: 'IN_PROGRESS',
    isPublic: true,
    votes: 17,
    ageDays: 16,
    update: 'First version is in testing.',
  },
  {
    title: 'Mobile app',
    description: 'An app for my phone would make this much more convenient on the go.',
    type: 'FEATURE',
    status: 'UNDER_REVIEW',
    isPublic: true,
    votes: 9,
    ageDays: 14,
  },
  {
    title: 'Slack integration',
    description: 'Post a message in our Slack channel when a new idea comes in.',
    type: 'FEATURE',
    status: 'PLANNED',
    isPublic: true,
    votes: 12,
    ageDays: 13,
    update: 'Planned for next quarter.',
  },
  {
    title: 'Checkout button does nothing',
    description: 'On the basket page the checkout button does not respond when I click it.',
    type: 'BUG',
    status: 'COMPLETED',
    isPublic: true,
    votes: 5,
    ageDays: 12,
    comment: 'Reproduced on Safari. Fixed in the last release.',
    update: 'Fixed. Thanks for reporting it!',
  },
  {
    title: 'Search is slow',
    description: 'Searching my feedback takes several seconds when I have a lot of items.',
    type: 'BUG',
    status: 'IN_PROGRESS',
    isPublic: true,
    votes: 6,
    ageDays: 10,
  },
  {
    title: 'Email notifications',
    description: 'Tell me by email when the status of an idea I voted for changes.',
    type: 'FEATURE',
    status: 'PLANNED',
    isPublic: true,
    votes: 15,
    ageDays: 9,
  },
  {
    title: 'Single sign-on',
    description: 'Our company requires SSO with Google Workspace for every tool we use.',
    type: 'FEATURE',
    status: 'UNDER_REVIEW',
    isPublic: false,
    votes: 0,
    ageDays: 8,
    comment: 'Ask sales which customers need this before we commit.',
  },
  {
    title: 'Typo on the pricing page',
    description: 'The word "recieve" is misspelled in the third paragraph of the pricing page.',
    type: 'BUG',
    status: 'COMPLETED',
    isPublic: false,
    votes: 0,
    ageDays: 7,
  },
  {
    title: 'Love the new design',
    description: 'Just wanted to say the new layout is much easier to use. Great job!',
    type: 'OTHER',
    status: 'UNDER_REVIEW',
    isPublic: false,
    votes: 0,
    ageDays: 5,
  },
  {
    title: 'Custom domain for the roadmap',
    description: 'I would like our public roadmap to live on roadmap.ourcompany.com.',
    type: 'FEATURE',
    status: 'DECLINED',
    isPublic: true,
    votes: 3,
    ageDays: 5,
    comment: 'Out of scope for now. Revisit if demand grows.',
  },
  {
    title: 'Cannot upload a profile picture',
    description: 'The upload spinner never finishes when I choose a photo from my phone.',
    type: 'BUG',
    status: 'UNDER_REVIEW',
    isPublic: false,
    votes: 0,
    ageDays: 3,
  },
  {
    title: 'Keyboard shortcuts',
    description: 'Shortcuts for common actions would speed up my daily triage a lot.',
    type: 'FEATURE',
    status: 'UNDER_REVIEW',
    isPublic: true,
    votes: 4,
    ageDays: 2,
  },
  {
    title: 'Bulk archive',
    description: 'Let me select several old items and archive them all at once.',
    type: 'FEATURE',
    status: 'UNDER_REVIEW',
    isPublic: false,
    votes: 0,
    ageDays: 1,
  },
];

async function main() {
  if (await prisma.user.findUnique({ where: { email: DEMO_EMAIL } })) {
    console.log(`Sample data already exists (${DEMO_EMAIL}). Nothing was changed.`);
    return;
  }

  const password = randomBytes(9).toString('base64url');
  const user = await prisma.user.create({
    data: { email: DEMO_EMAIL, name: 'Demo User', passwordHash: await hashPassword(password) },
  });
  const workspace = await prisma.workspace.create({
    data: {
      name: 'Demo Co (sample data)',
      slug: `demo-co-${randomBytes(3).toString('hex')}`,
      members: { create: { userId: user.id, role: 'OWNER' } },
    },
  });
  const project = await prisma.project.create({
    data: {
      workspaceId: workspace.id,
      name: 'Demo Shop (sample data)',
      publicKey: generatePublicKey(),
      roadmapPublic: true,
    },
  });

  for (const item of ITEMS) {
    const created = await prisma.feedback.create({
      data: {
        projectId: project.id,
        type: item.type,
        status: item.status,
        title: item.title,
        description: item.description,
        isPublic: item.isPublic,
        createdAt: daysAgo(item.ageDays),
        updatedAt: daysAgo(Math.max(0, item.ageDays - 2)),
      },
    });
    if (item.votes > 0) {
      await prisma.vote.createMany({
        data: Array.from({ length: item.votes }, (_, i) => ({
          feedbackId: created.id,
          voterKey: createHash('sha256').update(`demo-${created.id}-${i}`).digest('hex'),
          createdAt: daysAgo(Math.max(0, item.ageDays - 1)),
        })),
      });
    }
    if (item.comment) {
      await prisma.comment.create({
        data: {
          feedbackId: created.id,
          authorId: user.id,
          body: item.comment,
          createdAt: daysAgo(Math.max(0, item.ageDays - 1)),
        },
      });
    }
    if (item.update) {
      await prisma.roadmapUpdate.create({
        data: {
          feedbackId: created.id,
          body: item.update,
          createdAt: daysAgo(Math.max(0, item.ageDays - 2)),
        },
      });
    }
  }

  console.log('Sample data created.\n');
  console.log(`  Log in with:  ${DEMO_EMAIL}`);
  console.log(`  Password:     ${password}   (shown once, so write it down)`);
  console.log(`  Public roadmap:  ${env.WEB_ORIGIN}/roadmap/${project.publicKey}`);
  console.log(`  Public key:      ${project.publicKey}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

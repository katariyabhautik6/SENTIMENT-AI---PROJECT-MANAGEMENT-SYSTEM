import { DEFAULT_WORKFLOW_STAGES, type ProjectPriorityValue, type ProjectTypeValue } from '../models/Project.js';

export interface TemplateSeedItem {
  name: string;
  projectType: ProjectTypeValue;
  description: string;
  workflowStages: string[];
  defaultPriority: ProjectPriorityValue;
  checklist: string[];
  milestones: { title: string; offsetDays: number }[];
}

export const INITIAL_PROJECT_TEMPLATES: TemplateSeedItem[] = [
  {
    name: 'Website Development',
    projectType: 'Website Development',
    description:
      'Structured delivery template for responsive marketing sites, landing pages, SEO setup, and CMS publishing.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'Medium',
    checklist: [
      'Brand & wireframes sign-off',
      'Responsive component library implementation',
      'Technical SEO & Lighthouse performance pass',
      'Production DNS & analytics verification',
    ],
    milestones: [
      { title: 'Design & Wireframes Approved', offsetDays: 7 },
      { title: 'Staging Site Review', offsetDays: 21 },
      { title: 'Production Launch', offsetDays: 30 },
    ],
  },
  {
    name: 'Web Application',
    projectType: 'Web Application',
    description:
      'End-to-end SaaS web application blueprint covering API architecture, frontend modules, RBAC, and integration testing.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'High',
    checklist: [
      'System architecture & database schema review',
      'Authentication & authorization endpoints',
      'Core UI workflows & responsive states',
      'Automated API & E2E verification',
    ],
    milestones: [
      { title: 'API Contract & Schema Freeze', offsetDays: 10 },
      { title: 'Feature Complete Beta', offsetDays: 28 },
      { title: 'Production Release', offsetDays: 42 },
    ],
  },
  {
    name: 'AI/ML Development',
    projectType: 'AI/ML Project',
    description:
      'Machine learning & NLP pipeline lifecycle from dataset curation and model evaluation to low-latency inference deployment.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'Urgent',
    checklist: [
      'Training & evaluation dataset curation',
      'Baseline model benchmarking & error analysis',
      'Quantization & latency SLA optimization',
      'Shadow deployment & drift monitoring',
    ],
    milestones: [
      { title: 'Dataset & Baseline Metrics', offsetDays: 10 },
      { title: 'Model Evaluation Gate', offsetDays: 24 },
      { title: 'Inference Cluster Rollout', offsetDays: 38 },
    ],
  },
  {
    name: 'Mobile Application',
    projectType: 'Mobile Application',
    description:
      'Cross-platform iOS & Android delivery template covering navigation, offline sync, push notifications, and store review.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'High',
    checklist: [
      'Mobile UX flows & navigation shell',
      'SSO & secure token storage',
      'Offline state & push notification handling',
      'TestFlight & Play Console release prep',
    ],
    milestones: [
      { title: 'Interactive Prototype Sign-Off', offsetDays: 10 },
      { title: 'Internal Alpha Build', offsetDays: 25 },
      { title: 'App Store Submission', offsetDays: 45 },
    ],
  },
  {
    name: 'QA & Testing',
    projectType: 'QA & Testing',
    description:
      'Comprehensive quality assurance blueprint covering automated regression suites, load testing, and release sign-off.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'High',
    checklist: [
      'Test plan & critical user journey matrix',
      'Automated Playwright / API regression scripts',
      'Concurrency & soak load test execution',
      'Defect triage & release readiness report',
    ],
    milestones: [
      { title: 'Test Strategy Sign-Off', offsetDays: 5 },
      { title: 'Automation Suite Complete', offsetDays: 16 },
      { title: 'Release Sign-Off Report', offsetDays: 25 },
    ],
  },
  {
    name: 'Custom Software',
    projectType: 'Custom Software',
    description:
      'Tailored enterprise middleware, integrations, and compliance tooling template with milestone governance.',
    workflowStages: [...DEFAULT_WORKFLOW_STAGES],
    defaultPriority: 'Medium',
    checklist: [
      'Stakeholder discovery & integration specs',
      'Core service & connector implementation',
      'Security audit & observability dashboards',
      'Client UAT & operational handover',
    ],
    milestones: [
      { title: 'Technical Specification Approved', offsetDays: 8 },
      { title: 'Integration Sandbox UAT', offsetDays: 26 },
      { title: 'Production Cutover', offsetDays: 40 },
    ],
  },
];

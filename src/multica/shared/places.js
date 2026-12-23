// What the pages of the window are called, their icons (a path in a box of 16) and their groups in the list of pages: a line
// parts two groups, the last one keeps to the foot.
export const PLACE_FOOT = 3;
export const PLACE_LOOKS = {
  inbox: [['收件箱', 'Inbox'], 0, 'M2.4 9.4 4.2 3.6h7.6l1.8 5.8v3H2.4zM2.4 9.4h3.2l.9 1.6h3l.9-1.6h3.2'],
  issues: [['任务', 'Issues'], 0, 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2M8 6.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2'],
  projects: [['项目', 'Projects'], 0, 'M2.2 4.6A1.4 1.4 0 0 1 3.6 3.2h2.6l1.5 1.6h4.7a1.4 1.4 0 0 1 1.4 1.4v5.2a1.4 1.4 0 0 1-1.4 1.4H3.6a1.4 1.4 0 0 1-1.4-1.4z'],
  agents: [['智能体', 'Agents'], 1, 'M4.6 5.4h6.8a1.8 1.8 0 0 1 1.8 1.8v3.6a1.8 1.8 0 0 1-1.8 1.8H4.6a1.8 1.8 0 0 1-1.8-1.8V7.2a1.8 1.8 0 0 1 1.8-1.8M8 5.4V3M6 8.2v1.4M10 8.2v1.4'],
  automations: [['自动化', 'Automations'], 1, 'M13.2 8A5.2 5.2 0 1 1 11.4 4M11.6 2v2.4H9.2M8 5.4V8l1.8 1.2'],
  skills: [['技能', 'Skills'], 1, 'M8.8 1.8 3.6 9h3.8l-.8 5.2L12.4 7H8.4z'],
  docs: [['知识库', 'Docs'], 1, 'M8 4.6C6.9 3.6 5.2 3.2 2.6 3.2V12c2.6 0 4.3.4 5.4 1.4 1.1-1 2.8-1.4 5.4-1.4V3.2c-2.6 0-4.3.4-5.4 1.4M8 4.6v8.8'],
  machines: [['机器', 'Machines'], 2, 'M2.4 3.4h11.2v7.2H2.4zM5.6 13.2h4.8M8 10.6v2.6'],
  workspace: [['工作区', 'Workspace'], 2, 'M2.6 4.6h6M11.4 4.6h2M9.9 3.1v3M2.6 11.4h2M7.4 11.4h6M6 9.9v3'],
  cli: [['命令行', 'Commands'], PLACE_FOOT, 'M2.4 3h11.2v10H2.4zM4.8 6l2 2-2 2M8.4 10h2.6'],
};

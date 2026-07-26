begin;
select plan(5);

select has_table('public', 'projects', 'projects exists');
select has_table('public', 'runs', 'runs exists');
select has_table('public', 'turns', 'turns exists');
select has_function('public', 'search_project_knowledge', 'search function exists');
select policies_are(
  'public',
  'knowledge_items',
  array['knowledge_member_read', 'knowledge_member_write'],
  'knowledge policies are explicit'
);

select * from finish();
rollback;


/**
 * Gives a person a role on the dashboard team (admin or approver), or removes them.
 *
 *   dashboard/node_modules/.bin/tsx tools/add-team-member.mts --email person@company.com --role admin
 *   dashboard/node_modules/.bin/tsx tools/add-team-member.mts --email person@company.com --remove
 *
 * If the person already has a sign-in (created in Supabase: Authentication > Users > Add user) only the role is set.
 * If not, set TEAM_MEMBER_PASSWORD in your terminal first and the sign-in is created too:
 *   TEAM_MEMBER_PASSWORD='a long password' dashboard/node_modules/.bin/tsx tools/add-team-member.mts --email ... --role admin
 * The password is never printed. With --remove the sign-in itself is deleted as well.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { adminClient } from '../dashboard/src/lib/supabase/admin'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'))

const { values } = parseArgs({
  options: { email: { type: 'string' }, role: { type: 'string' }, remove: { type: 'boolean', default: false } },
})
const email = values.email?.trim().toLowerCase()
if (!email) {
  console.error('Missing --email')
  process.exit(2)
}
if (!values.remove && values.role !== 'admin' && values.role !== 'approver') {
  console.error('--role must be admin or approver')
  process.exit(2)
}

const supabase = adminClient()
const { data: list, error: listError } = await supabase.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw new Error(`Could not list users: ${listError.message}`)
let user = list.users.find((u) => u.email?.toLowerCase() === email)

if (values.remove) {
  if (!user) {
    console.log(`No sign-in found for ${email}. Nothing to remove.`)
    process.exit(0)
  }
  const { error } = await supabase.auth.admin.deleteUser(user.id)
  if (error) throw new Error(`Could not remove: ${error.message}`)
  console.log(`Removed ${email} (sign-in and team role).`)
  process.exit(0)
}

if (!user) {
  const password = process.env.TEAM_MEMBER_PASSWORD
  if (!password) {
    console.error(`No sign-in exists for ${email}. Create one in Supabase (Authentication > Users > Add user), or set TEAM_MEMBER_PASSWORD and run again.`)
    process.exit(1)
  }
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw new Error(`Could not create the sign-in: ${error?.message}`)
  user = data.user
  console.log(`Created a sign-in for ${email}.`)
}

const { error } = await supabase.from('team_members').upsert({ user_id: user.id, role: values.role })
if (error) throw new Error(`Could not set the role: ${error.message}`)
console.log(`${email} is now ${values.role}.`)

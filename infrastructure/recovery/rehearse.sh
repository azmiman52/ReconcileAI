#!/usr/bin/env bash
# Run only via tests/recovery/rehearse.mjs in a disposable, networkless container.
set -euo pipefail
cd "$(mktemp -d)"
export PGHOST="$PWD" PGDATABASE=postgres PGUSER=postgres
mkdir archive
initdb -D primary --auth-local=trust --auth-host=reject --data-checksums >/dev/null
cat >>primary/postgresql.conf <<EOF
listen_addresses = ''
unix_socket_directories = '$PWD'
shared_buffers = '16MB'
max_connections = 12
archive_mode = on
archive_command = 'test ! -f $PWD/archive/%f && cp %p $PWD/archive/%f'
EOF

start() {
  pg_ctl -D "$1" -l "$PWD/$1.log" -o "-p $2" -w start >/dev/null || {
    tail -30 "$1.log"
    exit 1
  }
}
sql() { psql -p "$1" -XqAt -v ON_ERROR_STOP=1 -c "$2"; }
await_value() {
  for i in {1..100}; do
    if [[ $(sql "$1" "$2") == "$3" ]]; then return 0; fi
    sleep 0.2
  done
  echo "Expected $3 on port $1" >&2
  exit 1
}
start primary 5432
sql 5432 "CREATE TABLE synthetic (id integer PRIMARY KEY, amount_idr bigint NOT NULL);
          INSERT INTO synthetic VALUES (1,2000000)"
pg_basebackup -p 5432 -D base -X stream -c fast
pg_verifybackup base
cp -a base replica
touch replica/standby.signal
echo "primary_conninfo = 'host=$PWD port=5432 user=postgres'" >>replica/postgresql.auto.conf
start replica 5433
await_value 5432 "SELECT count(*) FROM pg_stat_replication WHERE state='streaming'" 1
sql 5432 "INSERT INTO synthetic VALUES (2,1970000)"
await_value 5433 "SELECT sum(amount_idr) FROM synthetic WHERE pg_is_in_recovery()" 3970000
echo "PASS streaming replica replayed the second commit"

sql 5432 "SELECT pg_create_restore_point('before_third')"
sql 5432 "INSERT INTO synthetic VALUES (3,30000)"
segment=$(sql 5432 "SELECT pg_walfile_name(pg_current_wal_lsn())")
sql 5432 "SELECT pg_switch_wal()"
await_value 5432 "SELECT count(*) FROM pg_ls_dir('pg_wal/archive_status') AS f WHERE f='$segment.done'" 1
await_value 5433 "SELECT sum(amount_idr) FROM synthetic" 4000000
# Fence the old primary before promotion. Never start it again.
pg_ctl -D primary -m fast -w stop
pg_ctl -D replica -w promote
sql 5433 "INSERT INTO synthetic VALUES (4,5000)"
await_value 5433 "SELECT sum(amount_idr) FROM synthetic WHERE NOT pg_is_in_recovery()" 4005000
echo "PASS promoted replica accepted an independent write"

cp -a base restored
touch restored/recovery.signal
cat >>restored/postgresql.auto.conf <<EOF
archive_mode = off
restore_command = 'cp $PWD/archive/%f %p'
recovery_target_timeline = 'current'
recovery_target_name = 'before_third'
recovery_target_action = 'promote'
EOF
start restored 5434
await_value 5434 "SELECT array_agg(id ORDER BY id) FROM synthetic WHERE NOT pg_is_in_recovery()" '{1,2}'
await_value 5434 "SELECT sum(amount_idr) FROM synthetic" 3970000
echo "PASS archive recovery included the post-backup commit and excluded both later writes"
pg_ctl -D restored -m fast -w stop
pg_ctl -D replica -m fast -w stop

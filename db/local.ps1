$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\.."
$exe = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe"
if (!(Test-Path localdb\mysql)) {
 New-Item -ItemType Directory localdb -Force | Out-Null
 & $exe --no-defaults --initialize-insecure "--datadir=$pwd\localdb" --console
 if ($LASTEXITCODE) { throw 'Initialization failed' }
}
if (!(Test-Path .env)) {
 node db/local.js
}
if (!(Select-String -Path .env -Pattern '^DB_PORT=33307$')) {throw 'Expected local .env'}
$argsList = @('--no-defaults',"--datadir=$pwd\localdb",'--port=33307','--bind-address=127.0.0.1','--mysqlx=OFF','--console')
if(Test-Path init.sql){$argsList += "--init-file=$pwd\init.sql"}
& $exe @argsList

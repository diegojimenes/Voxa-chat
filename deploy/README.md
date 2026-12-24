# Retenção de mensagens e mídia

`apps/api/scripts/cleanup-retention.mjs` remove mensagens de canais e conversas diretas com mais de 7 dias. Depois, remove arquivos de mídia antigos que não estejam mais ligados a mensagens, posts, figurinhas ou comentários. O diretório de mídia é validado antes de cada remoção.

No VPS, instale `deploy/voxa-retention.sh` como `/usr/local/bin/voxa-retention` e `deploy/voxa-retention.cron` em `/etc/cron.d/voxa-retention`. O cron usa o fuso local do servidor, que deve ser `America/Sao_Paulo`, e executa aos domingos às 05:00. A conta `voxa` precisa ser dona do banco, da pasta de uploads e do arquivo de log em `/var/lib/voxa`.

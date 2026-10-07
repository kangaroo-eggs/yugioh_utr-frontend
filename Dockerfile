# 前端 Dockerfile
# 使用輕量級 Alpine Nginx 映像檔
FROM nginx:alpine

# 移除預設設定
RUN rm /etc/nginx/conf.d/default.conf

# 複製自訂的 Nginx 反向代理配置
COPY nginx.conf /etc/nginx/conf.d/default.conf

# 複製靜態網站檔案
COPY index.html /usr/share/nginx/html/
COPY style.css /usr/share/nginx/html/
COPY script.js /usr/share/nginx/html/
COPY data/ /usr/share/nginx/html/data/

# 開放 HTTP 80 連接埠
EXPOSE 80

# 預設以前景方式啟動 Nginx
CMD ["nginx", "-g", "daemon off;"]

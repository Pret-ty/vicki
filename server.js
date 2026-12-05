require('dotenv').config({ override: process.env.NODE_ENV !== 'production' });
const path = require('path');
const express = require('express');
const app = require('./api/index');

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Vicky's Food Express prêt sur http://localhost:${PORT}`);
  console.log(`Cloudinary cloud actif : ${process.env.CLOUDINARY_CLOUD_NAME || 'non configuré'}`);
});

const { v2: cloudinary } = require('cloudinary');

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Envoie un buffer image vers Cloudinary et retourne { url, publicId }.
 */
function uploadImageBuffer(buffer, filenameHint = 'plat') {
  if (!isCloudinaryConfigured()) {
    const err = new Error(
      'Cloudinary n’est pas configuré (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET manquants).'
    );
    err.statusCode = 503;
    throw err;
  }

  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'vickys-food-express',
        resource_type: 'image',
        public_id: `${filenameHint.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()}-${Date.now()}`,
        transformation: [{ width: 1000, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );
    stream.end(buffer);
  });
}

async function destroyImage(publicId) {
  if (!publicId || !isCloudinaryConfigured()) return;
  configureCloudinary();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  } catch {
    // Ne bloque pas la suppression en base si Cloudinary échoue
  }
}

module.exports = {
  isCloudinaryConfigured,
  uploadImageBuffer,
  destroyImage,
};

const { randomUUID } = require('crypto');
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

function createVideoUploadSignature() {
  if (!isCloudinaryConfigured()) {
    const err = new Error(
      'Cloudinary n’est pas configuré (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET manquants).'
    );
    err.statusCode = 503;
    throw err;
  }

  configureCloudinary();

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `vickys-food-express/events/event-${randomUUID()}`;
  const signature = cloudinary.utils.api_sign_request(
    { public_id: publicId, timestamp },
    process.env.CLOUDINARY_API_SECRET
  );

  return {
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    publicId,
    signature,
    timestamp,
  };
}

function isEventVideoPublicId(publicId) {
  return /^vickys-food-express\/events\/event-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    publicId
  );
}

function getVideoPlaybackUrl(publicId) {
  if (!isCloudinaryConfigured()) {
    const err = new Error(
      'Cloudinary n’est pas configuré (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET manquants).'
    );
    err.statusCode = 503;
    throw err;
  }

  configureCloudinary();
  return cloudinary.url(publicId, {
    resource_type: 'video',
    secure: true,
    format: 'mp4',
    transformation: [{ quality: 'auto' }],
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

async function destroyVideo(publicId) {
  if (!publicId || !isCloudinaryConfigured()) {
    const err = new Error('Cloudinary n’est pas configuré.');
    err.statusCode = 503;
    throw err;
  }
  configureCloudinary();
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: 'video',
    invalidate: true,
  });
  if (!result || !['ok', 'not found'].includes(result.result)) {
    const err = new Error('Impossible de supprimer la vidéo sur Cloudinary.');
    err.statusCode = 502;
    throw err;
  }
}

module.exports = {
  isCloudinaryConfigured,
  uploadImageBuffer,
  destroyImage,
  createVideoUploadSignature,
  isEventVideoPublicId,
  getVideoPlaybackUrl,
  destroyVideo,
};

import React, { useState } from "react";
import { postAnswer } from "../../api/answerAPI";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

function NewAnswer({ questionId, currentUser, onAnswerPosted }) {
    const { t } = useLanguage();
    const [content, setContent] = useState("");
    const [imageFile, setImageFile] = useState(null);
    const [videoFile, setVideoFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!currentUser?.token) {
            setError(t("Please sign in to post an answer."));
            return;
        }

        setError("");
        setLoading(true);
        try {
            let response;
            if (imageFile || videoFile) {
                const formData = new FormData();
                formData.append('content', content);
                formData.append('question_id', questionId);
                if (imageFile) formData.append('image', imageFile);
                if (videoFile) formData.append('video', videoFile);
                response = await postAnswer(formData, currentUser.token);
            } else {
                response = await postAnswer({
                    content: content,
                    question_id: questionId,
                }, currentUser.token);
            }

            if (response.answerId) {
                setContent("");
                setImageFile(null);
                setVideoFile(null);
                onAnswerPosted(); // This triggers the refresh in the parent
            }
        } catch (error) {
            console.error("Failed to post answer:", error);
            setError(t(error.message || "Failed to post your answer. Please try again."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="new-answer-form">
            {error && <p className="error-message" role="alert">{t(error)} {!currentUser?.token && <Link to="/login">{t("Sign in")}</Link>}</p>}
            <textarea
                placeholder={t("Write your answer...")}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                className="answer-textarea"
            />
            {/* file inputs for image/video */}
            <div className="file-input-group">
                <label>
                    {t("Image (optional):")}
                    <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setImageFile(e.target.files[0] || null)}
                    />
                </label>
            </div>
            <div className="file-input-group">
                <label>
                    {t("Video (optional):")}
                    <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => setVideoFile(e.target.files[0] || null)}
                    />
                </label>
            </div>
            {/* previews */}
            {imageFile && (
                <div className="preview-container">
                    <img
                        src={URL.createObjectURL(imageFile)}
                        alt={t("Preview")}
                        className="preview-image"
                    />
                </div>
            )}
            {videoFile && (
                <div className="preview-container">
                    <video
                        controls
                        src={URL.createObjectURL(videoFile)}
                        className="preview-video"
                    />
                </div>
            )}
            <button 
                type="submit" 
                disabled={loading}
                className="submit-button"
            >
                {t(loading ? "Posting..." : "Post Answer")}
            </button>
        </form>
    );
}

export default NewAnswer;